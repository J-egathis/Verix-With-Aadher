import fs from 'fs';
import path from 'path';
import pool from '../config/database.js';
import { generateTicketsPDF } from '../services/pdfService.js';
import { generateQRCodesZip } from '../services/zipService.js';
import { createQRPayload } from '../utils/crypto.js';

const testExports = async () => {
  console.log('Testing PDF and ZIP export services...');
  const testDir = path.resolve('storage/exports');
  if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

  const event = {
    id: 1,
    name: 'Global Tech Summit 2026',
    venue: 'Metropolitan Grand Arena',
    event_date: '2026-11-15T09:00:00Z'
  };

  const tickets = [
    { qrNumber: 'QR-0001', payload: createQRPayload(1, 'QR-0001', 'sampletoken1') },
    { qrNumber: 'QR-0002', payload: createQRPayload(1, 'QR-0002', 'sampletoken2') },
    { qrNumber: 'QR-0003', payload: createQRPayload(1, 'QR-0003', 'sampletoken3') },
    { qrNumber: 'QR-0004', payload: createQRPayload(1, 'QR-0004', 'sampletoken4') },
    { qrNumber: 'QR-0005', payload: createQRPayload(1, 'QR-0005', 'sampletoken5') },
    { qrNumber: 'QR-0006', payload: createQRPayload(1, 'QR-0006', 'sampletoken6') },
  ];

  const pdfOutput = path.join(testDir, 'test_tickets.pdf');
  const zipOutput = path.join(testDir, 'test_qrcodes.zip');

  await generateTicketsPDF({ event, tickets, outputPath: pdfOutput });
  console.log(' PDF generated successfully at:', pdfOutput, `(${fs.statSync(pdfOutput).size} bytes)`);

  await generateQRCodesZip({ event, tickets, outputPath: zipOutput });
  console.log(' ZIP archive generated successfully at:', zipOutput, `(${fs.statSync(zipOutput).size} bytes)`);

  console.log('Both PDF and ZIP exports tested and validated!');
  process.exit(0);
};

testExports().catch(err => {
  console.error('Export test failed:', err);
  process.exit(1);
});
