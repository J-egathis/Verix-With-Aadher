import archiver from 'archiver';
import fs from 'fs';
import { renderQRPngFast } from '../utils/fastQrPng.js';

/**
 * Generate a ZIP archive containing individual QR code PNGs and a manifest.csv
 * 
 * @param {object} params
 * @param {object} params.event
 * @param {Array} params.tickets - Array of { qrNumber, payload }
 * @param {string} [params.outputPath]
 * @param {object} [params.stream]
 */
export const generateQRCodesZip = async ({ event, tickets, outputPath = null, stream = null }) => {
  return new Promise(async (resolve, reject) => {
    try {
      const archive = archiver('zip', {
        zlib: { level: 6 }
      });

      const writeStream = outputPath ? fs.createWriteStream(outputPath) : stream;
      if (writeStream) {
        archive.pipe(writeStream);
      }

      archive.on('error', (err) => reject(err));
      if (writeStream) {
        writeStream.on('close', () => resolve(outputPath));
        writeStream.on('finish', () => resolve(outputPath));
      }

      // 1. Create Manifest CSV
      let csvContent = 'QR_Number,Event_Name,Venue,Event_Date,Status,Created_At\n';
      const nowIso = new Date().toISOString();

      // 2. Generate PNG for each QR code (ultra-fast direct renderer) and append to archive
      for (let i = 0; i < tickets.length; i++) {
        const ticket = tickets[i];
        const qrBuffer = renderQRPngFast(ticket.payload, {
          width: 400,
          margin: 4,
          errorCorrectionLevel: 'H',
          dark: '#101B2A',
          light: '#FFFFFF'
        });

        // PNGs are already compressed -> store without re-compressing (much faster)
        archive.append(qrBuffer, { name: `qrcodes/${ticket.qrNumber}.png`, store: true });

        // Add to manifest
        csvContent += `"${ticket.qrNumber}","${event.name.replace(/"/g, '""')}","${(event.venue || '').replace(/"/g, '""')}","${event.event_date || ''}","UNUSED","${nowIso}"\n`;

        // Yield to the event loop periodically so the server keeps answering other requests
        if (i > 0 && i % 25 === 0) {
          await new Promise((r) => setImmediate(r));
        }
      }

      // Add manifest.csv to root of archive
      archive.append(csvContent, { name: 'manifest.csv' });

      // Add a README.txt instructions
      const readme = `MS VERIX – ONE-TIME EVENT QR VERIFICATION SYSTEM
==============================================
Event: ${event.name}
Total QR Codes: ${tickets.length}
Generated: ${new Date().toLocaleString()}

INSTRUCTIONS:
1. Each PNG file inside the 'qrcodes' folder contains a unique, cryptographically secure 256-bit token.
2. Each QR code can only be successfully verified ONCE at the entrance.
3. Keep tokens confidential until distributed to guests/ticket holders.
4. Duplicate scan attempts are flagged and logged in real-time.
`;
      archive.append(readme, { name: 'README.txt' });

      await archive.finalize();

      if (!writeStream) {
        resolve();
      }
    } catch (err) {
      reject(err);
    }
  });
};
