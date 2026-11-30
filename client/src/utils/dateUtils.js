/**
 * Parse MySQL / ISO date string into a valid Date object in IST (+05:30)
 */
export const parseISTDate = (val) => {
  if (!val) return null;
  if (val instanceof Date) return val;
  const str = String(val).trim();
  if (!str) return null;

  // If MySQL 'YYYY-MM-DD HH:MM:SS' without timezone offset, treat as IST (+05:30)
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(str)) {
    return new Date(`${str.replace(' ', 'T')}+05:30`);
  }
  return new Date(str);
};

/**
 * Format time as '07:15:30 PM' in Indian Standard Time (Asia/Kolkata)
 */
export const formatISTTime = (val) => {
  const d = parseISTDate(val);
  if (!d || isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  }).toUpperCase();
};

/**
 * Format date & time as '13 Nov 2026, 07:15:30 PM' in Indian Standard Time (Asia/Kolkata)
 */
export const formatISTDateTime = (val) => {
  const d = parseISTDate(val);
  if (!d || isNaN(d.getTime())) return '—';
  const datePart = d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  const timePart = d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  }).toUpperCase();
  return `${datePart}, ${timePart}`;
};

/**
 * Format date as '13 Nov 2026' in Indian Standard Time (Asia/Kolkata)
 */
export const formatISTDate = (val) => {
  const d = parseISTDate(val);
  if (!d || isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};
