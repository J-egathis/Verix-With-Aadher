import fs from 'fs';
import path from 'path';
import pool from '../config/database.js';
import { generateTicketsPDF } from './pdfService.js';
import { generateQRCodesZip } from './zipService.js';
import { createQRPayload, isGoldenPassNumber } from '../utils/crypto.js';
import { buildExportFingerprint, exportsDir } from '../utils/exportCache.js';

if (!fs.existsSync(exportsDir)) {
  fs.mkdirSync(exportsDir, { recursive: true });
}

// Same file requested twice at once -> both requests share ONE build (no duplicate CPU work)
const inFlightBuilds = new Map();

const normalizePassFilter = (raw) => {
  const v = String(raw || '').toUpperCase();
  return v === 'GOLDEN' || v === 'NORMAL' ? v : '';
};

/**
 * Ensures a PDF / ZIP export exists on disk for the event's CURRENT passes and returns its info.
 * Files are written to a temp path then atomically renamed, so a half-written file is never served.
 * @returns {Promise<{ status: number, message?: string, filePath?: string, downloadName?: string, contentType?: string }>}
 */
export const ensureExport = async (eventId, kind, passTypeRaw = '') => {
  const id = parseInt(eventId, 10);
  const passTypeFilter = normalizePassFilter(passTypeRaw);

  const [events] = await pool.query('SELECT * FROM events WHERE id = ?', [id]);
  if (events.length === 0) {
    return { status: 404, message: 'Event not found' };
  }
  const event = events[0];

  let sql = 'SELECT qr_number, pass_type, token_hash FROM qr_codes WHERE event_id = ?';
  if (passTypeFilter === 'GOLDEN') {
    sql += " AND (pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%')";
  } else if (passTypeFilter === 'NORMAL') {
    sql += " AND pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%'";
  }
  sql += ' ORDER BY id ASC';
  const [qrs] = await pool.query(sql, [id]);

  if (qrs.length === 0) {
    return { status: 404, message: 'No QR codes found for this event' };
  }

  const ext = kind === 'zip' ? 'zip' : 'pdf';
  const safeName = event.name.replace(/[^a-z0-9]/gi, '_');
  const typeTag = passTypeFilter ? `_${passTypeFilter}` : '';
  const filePath = path.join(
    exportsDir,
    `v15_ms_verix_event_${id}${typeTag}_total_${qrs.length}_${buildExportFingerprint(event, qrs)}.${ext}`
  );
  const downloadName =
    ext === 'zip'
      ? `ms_verix_qrcodes_${safeName}${typeTag}_${qrs.length}.zip`
      : `ms_verix_tickets_${safeName}${typeTag}_${qrs.length}.pdf`;
  const contentType = ext === 'zip' ? 'application/zip' : 'application/pdf';

  if (!fs.existsSync(filePath)) {
    if (!inFlightBuilds.has(filePath)) {
      const build = (async () => {
        const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
        try {
          const tickets = qrs.map((q) => {
            const pType =
              q.pass_type === 'GOLDEN' || isGoldenPassNumber(q.qr_number) ? 'GOLDEN' : 'NORMAL';
            return {
              qrNumber: q.qr_number,
              passType: pType,
              payload: createQRPayload(id, q.qr_number, q.token_hash, pType)
            };
          });
          if (ext === 'zip') {
            await generateQRCodesZip({ event, tickets, outputPath: tmpPath });
          } else {
            await generateTicketsPDF({ event, tickets, outputPath: tmpPath });
          }
          fs.renameSync(tmpPath, filePath);
        } catch (err) {
          try {
            fs.unlinkSync(tmpPath);
          } catch {}
          throw err;
        }
      })().finally(() => inFlightBuilds.delete(filePath));
      inFlightBuilds.set(filePath, build);
    }
    await inFlightBuilds.get(filePath);
  }

  return { status: 200, filePath, downloadName, contentType };
};

/**
 * Stream an export to the client with correct headers (Content-Length enables browser progress).
 */
export const sendExport = async (req, res, kind) => {
  const result = await ensureExport(req.params.eventId, kind, req.query.passType);
  if (result.status !== 200) {
    return res.status(result.status).json({ success: false, message: result.message });
  }
  const stat = fs.statSync(result.filePath);
  res.setHeader('Content-Type', result.contentType);
  res.setHeader('Content-Length', stat.size);
  res.setHeader('Content-Disposition', `attachment; filename="${result.downloadName}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
  const stream = fs.createReadStream(result.filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
    else res.destroy();
  });
  return stream.pipe(res);
};

/**
 * Build all common exports for one event, one after another (keeps CPU usage gentle).
 */
const warmEvent = async (eventId) => {
  for (const [kind, passType] of [
    ['pdf', ''],
    ['zip', ''],
    ['pdf', 'NORMAL'],
    ['pdf', 'GOLDEN'],
    ['zip', 'NORMAL'],
    ['zip', 'GOLDEN']
  ]) {
    try {
      await ensureExport(eventId, kind, passType);
    } catch (err) {
      console.warn(`Export pre-warm skipped (event ${eventId} ${kind} ${passType || 'ALL'}):`, err.message);
    }
  }
};

/**
 * Build all common exports for an event in the background so the FIRST click is instant.
 */
export const prewarmEventExports = (eventId) => {
  setTimeout(() => {
    warmEvent(eventId).catch(() => {});
  }, 300);
};

/**
 * Pre-warm exports for every event sequentially (used once at server startup).
 */
export const prewarmAllEventExports = async () => {
  // Give the server a few seconds to start answering users before background work begins
  await new Promise((r) => setTimeout(r, 5000));
  try {
    const [rows] = await pool.query(
      'SELECT e.id FROM events e WHERE EXISTS (SELECT 1 FROM qr_codes q WHERE q.event_id = e.id) ORDER BY e.created_at DESC'
    );
    for (const r of rows) {
      await warmEvent(r.id);
    }
  } catch (err) {
    console.warn('Startup export pre-warm skipped:', err.message);
  }
};
