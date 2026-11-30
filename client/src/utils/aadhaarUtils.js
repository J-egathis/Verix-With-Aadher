// Client-side Verhoeff checksum + formatting + fast JPEG photo compression helpers

const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
];

const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
];

export const stripAadhaarDigits = (raw) => String(raw || '').replace(/\D/g, '').slice(0, 12);

export const formatAadhaarInput = (raw) => {
  const digits = stripAadhaarDigits(raw);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
};

export const maskAadhaarDisplay = (raw) => {
  const digits = stripAadhaarDigits(raw);
  if (digits.length < 4) return 'XXXX XXXX XXXX';
  return `XXXX XXXX ${digits.slice(-4)}`;
};

export const verifyVerhoeffClient = (digits) => {
  if (!/^\d{12}$/.test(digits)) return false;
  let c = 0;
  const rev = digits.split('').reverse().map(Number);
  for (let i = 0; i < rev.length; i++) {
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][rev[i]]];
  }
  return c === 0;
};

export const validateAadhaarClient = (raw) => {
  const digits = stripAadhaarDigits(raw);
  if (digits.length === 0) return { valid: false, complete: false, message: '' };
  if (digits.length < 12) {
    return {
      valid: false,
      complete: false,
      message: `${digits.length}/12 digits entered`
    };
  }
  if (/^[01]/.test(digits)) {
    return {
      valid: false,
      complete: true,
      message: 'Aadhaar cannot start with 0 or 1.'
    };
  }
  if (/^(\d)\1{11}$/.test(digits)) {
    return {
      valid: false,
      complete: true,
      message: 'Invalid repeated Aadhaar number.'
    };
  }
  if (!verifyVerhoeffClient(digits)) {
    return {
      valid: false,
      complete: true,
      message: 'Invalid Aadhaar checksum — please verify all 12 digits.'
    };
  }
  return { valid: true, complete: true, digits, message: 'Valid 12-digit Aadhaar (Verhoeff verified)' };
};

/**
 * Compress an uploaded image File into a crisp lightweight JPEG data URL (max 900px)
 */
export const compressImageFileToDataUrl = (file, maxDimension = 960, quality = 0.8) => {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPEG, PNG, WebP).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to decode image file.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
};

/**
 * Capture a crisp compressed JPEG Data URL from a live <video> element
 */
export const captureVideoElementToDataUrl = (
  videoEl,
  { maxDimension = 960, quality = 0.82, mirror = false } = {}
) => {
  if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) {
    throw new Error('Camera feed is not ready yet.');
  }

  let width = videoEl.videoWidth;
  let height = videoEl.videoHeight;
  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(videoEl, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
};
