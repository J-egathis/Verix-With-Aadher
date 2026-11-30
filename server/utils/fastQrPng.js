import QRCode from 'qrcode';
import zlib from 'zlib';

/**
 * Ultra-fast QR -> PNG renderer.
 * Builds the QR matrix once (QRCode.create) and writes a 1-bit, 2-colour palette PNG
 * directly (row-copy per module). ~20-40x faster than QRCode.toBuffer for bulk ZIP exports
 * and produces small, standard PNG files that every scanner reads.
 */

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

const crc32 = (buf) => {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};

const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([len, typeAndData, crc]);
};

const hexToRgb = (hex) => {
  const h = String(hex || '#000000').replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const renderQRPngFast = (
  payload,
  { width = 400, margin = 2, errorCorrectionLevel = 'H', dark = '#101B2A', light = '#FFFFFF' } = {}
) => {
  const qr = QRCode.create(payload, { errorCorrectionLevel });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const totalModules = size + margin * 2;
  const scale = Math.max(1, Math.floor(width / totalModules));
  const imgSize = totalModules * scale;
  const rowBytes = Math.ceil(imgSize / 8);
  const stride = rowBytes + 1; // +1 filter byte per scanline

  const raw = Buffer.alloc(stride * imgSize); // zero = filter 0 + palette index 0 (light)

  for (let my = 0; my < totalModules; my++) {
    const rowStart = my * scale * stride;
    const qy = my - margin;
    if (qy >= 0 && qy < size) {
      // Paint dark modules for the first scanline of this module row
      for (let mx = 0; mx < size; mx++) {
        if (!data[qy * size + mx]) continue;
        const px0 = (mx + margin) * scale;
        for (let px = px0; px < px0 + scale; px++) {
          raw[rowStart + 1 + (px >> 3)] |= 0x80 >> (px & 7);
        }
      }
    }
    // Copy that scanline for the remaining (scale - 1) pixel rows
    for (let s = 1; s < scale; s++) {
      raw.copy(raw, rowStart + s * stride, rowStart, rowStart + stride);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(imgSize, 0);
  ihdr.writeUInt32BE(imgSize, 4);
  ihdr[8] = 1; // bit depth
  ihdr[9] = 3; // colour type: palette
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const plte = Buffer.from([...hexToRgb(light), ...hexToRgb(dark)]);
  const idat = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('PLTE', plte),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0))
  ]);
};
