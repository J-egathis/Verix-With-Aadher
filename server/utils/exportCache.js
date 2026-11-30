import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const exportsDir = path.resolve(__dirname, '../storage/exports');

/**
 * Unique fingerprint of the exact passes inside an export.
 * Includes event id + event created_at + every token hash, so if an event is
 * deleted/recreated or passes are regenerated, the cached PDF/ZIP is NEVER reused.
 */
export const buildExportFingerprint = (event, qrs) => {
  const h = crypto.createHash('sha256');
  h.update(`${event.id}|${event.created_at || ''}|${qrs.length}|`);
  for (const q of qrs) {
    h.update(`${q.qr_number}:${q.token_hash};`);
  }
  return h.digest('hex').slice(0, 20);
};

/**
 * Startup cleanup: remove ticket exports from older builds (non-v15 naming, no fingerprint)
 * and any half-written .tmp files. Current v15 fingerprinted files are always safe to keep.
 */
export const purgeLegacyExports = () => {
  try {
    if (!fs.existsSync(exportsDir)) return 0;
    let removed = 0;
    for (const name of fs.readdirSync(exportsDir)) {
      const isTmp = /\.tmp$/i.test(name);
      const isLegacyExport = /\.(pdf|zip)$/i.test(name) && !name.startsWith('v15_');
      if (isTmp || isLegacyExport) {
        try {
          fs.unlinkSync(path.join(exportsDir, name));
          removed += 1;
        } catch {}
      }
    }
    return removed;
  } catch {
    return 0;
  }
};

/**
 * Delete cached PDF/ZIP exports. With eventId -> only that event; without -> all ticket exports.
 */
export const purgeEventExports = (eventId = null) => {
  try {
    if (!fs.existsSync(exportsDir)) return 0;
    let removed = 0;
    for (const name of fs.readdirSync(exportsDir)) {
      if (!/\.(pdf|zip)$/i.test(name)) continue;
      const matches =
        eventId === null
          ? /_event_\d+/.test(name)
          : new RegExp(`_event_${parseInt(eventId, 10)}(_|\\.)`).test(name);
      if (matches) {
        try {
          fs.unlinkSync(path.join(exportsDir, name));
          removed += 1;
        } catch {}
      }
    }
    return removed;
  } catch {
    return 0;
  }
};
