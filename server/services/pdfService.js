import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const resolveAssetPath = (fileName) => {
  const candidates = [
    path.resolve(__dirname, '../assets', fileName),
    path.resolve(__dirname, '../../client/public', fileName),
    path.resolve(__dirname, '../public', fileName)
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
};

/**
 * Generate a printable PDF with event tickets/badges
 *
 * @param {object} params
 * @param {object} params.event - Event metadata (name, venue, event_date)
 * @param {Array} params.tickets - Array of { qrNumber, passType, payload }
 * @param {string} [params.outputPath] - Optional path to write file directly
 * @param {object} [params.stream] - Optional writable stream (e.g. res)
 */
export const generateTicketsPDF = async ({ event, tickets, outputPath = null, stream = null }) => {
  return new Promise(async (resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 28,
        info: {
          Title: `MS VERIX Tickets - ${event.name}`,
          Author: 'MS VERIX Event Verification System'
        }
      });

      const writeStream = outputPath ? fs.createWriteStream(outputPath) : stream;
      if (writeStream) {
        doc.pipe(writeStream);
      }

      const msTicketLogoPath =
        resolveAssetPath('ms-logo.png') || resolveAssetPath('murugan-solutions-logo.png');

      // Page dimensions (A4: 595.28 x 841.89 pt)
      const pageWidth = doc.page.width;
      const pageHeight = doc.page.height;

      // Exact 3 inch width x 5 inch height (1 inch = 72 pt -> 216 pt x 360 pt)
      // 2 columns x 2 rows = 4 tickets per A4 page at 100% exact physical scale
      const ticketWidth = 216; // 3 inches (3 * 72 pt)
      const ticketHeight = 360; // 5 inches (5 * 72 pt)
      const cols = 2;
      const rows = 2;
      const ticketsPerPage = cols * rows;

      const colGap = 28;
      const rowGap = 28;
      const startX = (pageWidth - (cols * ticketWidth + (cols - 1) * colGap)) / 2;
      const startY = (pageHeight - (rows * ticketHeight + (rows - 1) * rowGap)) / 2;

      const dateStr = event.event_date
        ? new Date(event.event_date).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
          })
        : 'Nov 15, 2026';
      const venueDateLine = `${event.venue || 'Nagore Dargah'}  |  ${dateStr}`;

      // Split Event Name into 2 balanced lines ("double line na irrukanum")
      const fullEventName = (event.name || 'Nagore 470th Grand Annual Kanduri Festival').trim();
      let eventLine1 = fullEventName;
      let eventLine2 = '';
      if (fullEventName.toLowerCase().includes('kanduri festival')) {
        const idx = fullEventName.toLowerCase().indexOf('kanduri festival');
        eventLine1 = fullEventName.slice(0, idx).trim();
        eventLine2 = fullEventName.slice(idx).trim();
      } else {
        const words = fullEventName.split(/\s+/);
        if (words.length >= 2) {
          const splitIdx = Math.ceil(words.length * 0.6);
          eventLine1 = words.slice(0, splitIdx).join(' ');
          eventLine2 = words.slice(splitIdx).join(' ');
        }
      }

      for (let i = 0; i < tickets.length; i++) {
        // Yield every few tickets so background builds never block live API requests
        if (i > 0 && i % 8 === 0) {
          await new Promise((r) => setImmediate(r));
        }
        const ticket = tickets[i];
        const indexOnPage = i % ticketsPerPage;

        if (i > 0 && indexOnPage === 0) {
          doc.addPage();
        }

        const col = indexOnPage % cols;
        const row = Math.floor(indexOnPage / cols);

        const x = startX + col * (ticketWidth + colGap);
        const y = startY + row * (ticketHeight + rowGap);

        const isGolden =
          ticket.passType === 'GOLDEN' ||
          /^(BRASS|GOLD)-/i.test(String(ticket.qrNumber || '').trim());

        // Draw 3" x 5" Ticket Card Outer Border
        doc
          .roundedRect(x, y, ticketWidth, ticketHeight, 10)
          .lineWidth(1)
          .strokeColor('#CBD5E1')
          .fillColor('#FFFFFF')
          .fillAndStroke();

        // Top Accent Bar
        const accentColor = '#101B2A';
        doc
          .roundedRect(x, y, ticketWidth, 28, 10)
          .fillColor(accentColor)
          .fill();
        doc
          .rect(x, y + 18, ticketWidth, 10)
          .fillColor(accentColor)
          .fill();

        // Top Bar Text: DARGAH • OFFICIAL ENTRY PASS
        doc
          .fillColor('#FFFFFF')
          .fontSize(9.5)
          .font('Helvetica-Bold')
          .text('DARGAH  •  OFFICIAL ENTRY PASS', x + 8, y + 9.5, {
            width: ticketWidth - 16,
            align: 'center'
          });

        // Venue & Date at the top above QR code ("Nagore Dargah | Nov 15, 2026 date top la irrukanum")
        doc
          .fillColor('#1E293B')
          .fontSize(8.5)
          .font('Helvetica')
          .text(venueDateLine, x + 8, y + 40, {
            width: ticketWidth - 16,
            align: 'center',
            lineBreak: false
          });

        // Center QR Code in the ticket (Ultra-fast vector rendering via QRCode.create)
        const qrSize = 140;
        const qrX = x + (ticketWidth - qrSize) / 2;
        const qrY = y + 58;

        const qrMatrix = QRCode.create(ticket.payload, { errorCorrectionLevel: 'M' });
        const modSize = qrMatrix.modules.size;
        const modData = qrMatrix.modules.data;
        const quietZone = 1;
        const cell = qrSize / (modSize + quietZone * 2);
        const cellH = Math.round((cell + 0.15) * 100) / 100;

        doc.fillColor('#000000');
        for (let r = 0; r < modSize; r++) {
          const rowOffset = r * modSize;
          const ry = Math.round((qrY + (r + quietZone) * cell) * 100) / 100;
          let c = 0;
          while (c < modSize) {
            if (modData[rowOffset + c]) {
              const startC = c;
              while (c < modSize && modData[rowOffset + c]) {
                c++;
              }
              doc.rect(
                Math.round((qrX + (startC + quietZone) * cell) * 100) / 100,
                ry,
                Math.round(((c - startC) * cell + 0.15) * 100) / 100,
                cellH
              );
            } else {
              c++;
            }
          }
        }
        doc.fill();

        // QR Number Badge (Gold background + Black font for Golden/Brass Pass; Light Slate + Black font for Normal/Silver Pass)
        const badgeY = qrY + qrSize + 7;
        const badgeW = 138;
        const badgeH = 22;
        const badgeX = x + (ticketWidth - badgeW) / 2;

        if (isGolden) {
          doc
            .roundedRect(badgeX, badgeY, badgeW, badgeH, 5)
            .lineWidth(0.8)
            .strokeColor('#D97706')
            .fillColor('#FBBF24')
            .fillAndStroke();
        } else {
          doc
            .roundedRect(badgeX, badgeY, badgeW, badgeH, 5)
            .fillColor('#F1F5F9')
            .fill();
        }

        doc
          .fillColor('#000000')
          .fontSize(11)
          .font('Helvetica-Bold')
          .text(ticket.qrNumber, x + 8, badgeY + 5.5, {
            width: ticketWidth - 16,
            align: 'center'
          });

        // Double-line Event Name placed below QR-0001
        const eventLineY = badgeY + badgeH + 12;
        doc
          .fillColor('#000000')
          .fontSize(10.5)
          .font('Helvetica-Bold')
          .text(eventLine1, x + 8, eventLineY, {
            width: ticketWidth - 16,
            align: 'center',
            lineBreak: false
          });

        if (eventLine2) {
          doc
            .fillColor('#000000')
            .fontSize(10.5)
            .font('Helvetica-Bold')
            .text(eventLine2, x + 8, eventLineY + 14, {
              width: ticketWidth - 16,
              align: 'center',
              lineBreak: false
            });
        }

        // Murugan Solutions Logo moved slightly higher up and slightly larger
        const logoW = 64;
        const logoX = x + (ticketWidth - logoW) / 2;
        const logoY = y + ticketHeight - 38;

        // "Admit One" centered individually between Kanduri Festival bottom and Murugan Solutions Logo top, larger & bold
        const eventBottomY = eventLine2 ? eventLineY + 25 : eventLineY + 11;
        const admitOneY = eventBottomY + (logoY - eventBottomY - 12) / 2;
        doc
          .fillColor('#000000')
          .fontSize(12.5)
          .font('Helvetica-Bold')
          .text('ADMIT ONE', x + 8, admitOneY, {
            width: ticketWidth - 16,
            align: 'center',
            lineBreak: false
          });

        if (msTicketLogoPath) {
          doc.image(msTicketLogoPath, logoX, logoY, {
            width: logoW
          });
        } else {
          doc
            .fillColor('#000000')
            .fontSize(6.5)
            .font('Helvetica-Bold')
            .text('MURUGAN SOLUTIONS', x + 8, logoY + 4, {
              width: ticketWidth - 16,
              align: 'center'
            });
        }
      }

      doc.end();

      if (writeStream) {
        writeStream.on('finish', () => resolve(outputPath));
        writeStream.on('error', (err) => reject(err));
      } else {
        resolve();
      }
    } catch (err) {
      reject(err);
    }
  });
};

/**
 * Generate a modern executive Audit & Verification Summary Report PDF
 * Includes:
 *  1. Overall Combined Analysis (Normal Pass + Golden Pass)
 *  2. Normal Pass Individual Report (QR-...)
 *  3. Golden Pass VIP Individual Report (GOLD-...)
 *  4. Security & Verification Breakdown Table
 *  5. Entrance Officer Productivity Table
 */
export const generateEventReportPDF = async ({
  event,
  summary = {},
  topScanners = [],
  outputPath = null,
  stream = null
}) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 28,
        info: {
          Title: `MS VERIX Verification Audit Report - ${event?.name || 'Event'}`,
          Author: 'MS VERIX Official Event Verification System'
        }
      });

      const writeStream = outputPath ? fs.createWriteStream(outputPath) : stream;
      if (writeStream) {
        doc.pipe(writeStream);
      }

      const msLogoPath = resolveAssetPath('ms-m-logo.png');
      const policeLogoPath = resolveAssetPath('tn-police-logo.png');
      const muruganLogoPath = resolveAssetPath('murugan-solutions-logo.png');

      const pageWidth = doc.page.width; // 595.28
      const margin = 28;
      const contentWidth = pageWidth - margin * 2; // 539.28

      const totalQRs = Number(summary.totalQRs) || 0;
      const normalQRs = Number(summary.normalQRs) || 0;
      const goldenQRs = Number(summary.goldenQRs) || 0;
      const verifiedQRs = Number(summary.verifiedQRs) || 0;
      const normalVerifiedQRs = Number(summary.normalVerifiedQRs) || 0;
      const goldenVerifiedQRs = Number(summary.goldenVerifiedQRs) || 0;
      const unusedQRs = Number(summary.unusedQRs) || 0;
      const normalUnusedQRs = Number(summary.normalUnusedQRs) || 0;
      const goldenUnusedQRs = Number(summary.goldenUnusedQRs) || 0;
      const duplicateAttempts = Number(summary.duplicateAttempts) || 0;
      const normalDuplicateAttempts = Number(summary.normalDuplicateAttempts) || 0;
      const goldenDuplicateAttempts = Number(summary.goldenDuplicateAttempts) || 0;
      const invalidScans = Number(summary.invalidScans) || 0;
      const revokedQRs = Number(summary.revokedQRs) || 0;

      const overallRate =
        totalQRs > 0 ? `${((verifiedQRs / totalQRs) * 100).toFixed(1)}%` : '0.0%';
      const normalRate =
        normalQRs > 0 ? `${((normalVerifiedQRs / normalQRs) * 100).toFixed(1)}%` : '0.0%';
      const goldenRate =
        goldenQRs > 0 ? `${((goldenVerifiedQRs / goldenQRs) * 100).toFixed(1)}%` : '0.0%';

      // =========================================================================
      // 1. MODERN EXECUTIVE HEADER BANNER
      // =========================================================================
      const headerY = 24;
      const headerH = 82;

      doc
        .roundedRect(margin, headerY, contentWidth, headerH, 10)
        .fillColor('#0F172A')
        .fill();

      // Gold accent bar along bottom of header
      doc
        .roundedRect(margin, headerY + headerH - 4, contentWidth, 4, 2)
        .fillColor('#F59E0B')
        .fill();

      if (msLogoPath) {
        doc.image(msLogoPath, margin + 16, headerY + 18, { width: 26, height: 26 });
      }

      const titleX = msLogoPath ? margin + 56 : margin + 16;
      doc
        .fillColor('#FBBF24')
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text('MS VERIX  •  OFFICIAL SECURITY & ADMISSION AUDIT REPORT', titleX, headerY + 13);

      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(13)
        .text(
          event?.name || 'Nagore 470th Grand Annual Kanduri Festival',
          titleX,
          headerY + 25,
          { width: contentWidth - 180, ellipsis: true }
        );

      const eventDateStr = event?.event_date
        ? new Date(event.event_date).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
          })
        : 'Nov 15, 2026';

      doc
        .fillColor('#CBD5E1')
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          `Venue: ${event?.venue || 'Nagore Dargah'}   •   Event Date: ${eventDateStr}`,
          titleX,
          headerY + 44
        );

      doc
        .fillColor('#FDE68A')
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(
          'Authority: The Superintendent of Police (SP) • Nagapattinam',
          titleX,
          headerY + 57
        );

      // Right side of Header: Police Logo + Audit Timestamp Badge
      if (policeLogoPath) {
        doc
          .roundedRect(margin + contentWidth - 48, headerY + 12, 34, 34, 6)
          .fillColor('#FFFFFF')
          .fill();
        doc.image(policeLogoPath, margin + contentWidth - 45, headerY + 15, {
          width: 28,
          height: 28
        });
      }

      doc
        .fillColor('#94A3B8')
        .font('Helvetica')
        .fontSize(6.5)
        .text(`Generated: ${new Date().toLocaleString()}`, margin + contentWidth - 175, headerY + 51, {
          width: 161,
          align: 'right'
        });

      doc
        .fillColor('#34D399')
        .font('Helvetica-Bold')
        .fontSize(7)
        .text('STATUS: AUDITED & VERIFIED', margin + contentWidth - 175, headerY + 62, {
          width: 161,
          align: 'right'
        });

      // Helper function to draw KPI Card
      const drawKPICard = ({
        x,
        y,
        w,
        h,
        title,
        value,
        subtext,
        bgColor = '#F8FAFC',
        borderColor = '#E2E8F0',
        accentColor = '#2563EB',
        titleColor = '#475569',
        valueColor = '#0F172A',
        subColor = '#64748B'
      }) => {
        doc
          .roundedRect(x, y, w, h, 7)
          .lineWidth(1)
          .strokeColor(borderColor)
          .fillColor(bgColor)
          .fillAndStroke();

        // Left vertical accent pill
        doc
          .roundedRect(x + 6, y + 8, 3, h - 16, 1.5)
          .fillColor(accentColor)
          .fill();

        doc
          .fillColor(titleColor)
          .font('Helvetica-Bold')
          .fontSize(6.8)
          .text(title.toUpperCase(), x + 15, y + 8, { width: w - 20, ellipsis: true });

        doc
          .fillColor(valueColor)
          .font('Helvetica-Bold')
          .fontSize(14)
          .text(String(value), x + 15, y + 20, { width: w - 20, ellipsis: true });

        doc
          .fillColor(subColor)
          .font('Helvetica')
          .fontSize(6.5)
          .text(subtext, x + 15, y + 39, { width: w - 20, ellipsis: true });
      };

      // =========================================================================
      // 2. SECTION 1: OVERALL COMBINED ANALYSIS (NORMAL + GOLDEN)
      // =========================================================================
      let curY = headerY + headerH + 12;

      doc
        .roundedRect(margin, curY, 4, 12, 2)
        .fillColor('#1E40AF')
        .fill();
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('1. OVERALL COMBINED ANALYSIS (SILVER PASS + BRASS PASS)', margin + 10, curY + 1.5);
      doc
        .fillColor('#1E40AF')
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(`Overall Entry Rate: ${overallRate}`, margin + contentWidth - 140, curY + 2, {
          width: 140,
          align: 'right'
        });

      curY += 16;
      const gap = 8;
      const card5W = (contentWidth - gap * 4) / 5;
      const cardH = 52;

      drawKPICard({
        x: margin + 0 * (card5W + gap),
        y: curY,
        w: card5W,
        h: cardH,
        title: 'Total QR Passes',
        value: totalQRs.toLocaleString(),
        subtext: `Silver: ${normalQRs} • Brass: ${goldenQRs}`,
        bgColor: '#F8FAFC',
        borderColor: '#CBD5E1',
        accentColor: '#1E293B'
      });

      drawKPICard({
        x: margin + 1 * (card5W + gap),
        y: curY,
        w: card5W,
        h: cardH,
        title: 'Total Verified',
        value: verifiedQRs.toLocaleString(),
        subtext: `Silver: ${normalVerifiedQRs} • Brass: ${goldenVerifiedQRs}`,
        bgColor: '#ECFDF5',
        borderColor: '#A7F3D0',
        accentColor: '#059669',
        titleColor: '#065F46',
        valueColor: '#047857',
        subColor: '#059669'
      });

      drawKPICard({
        x: margin + 2 * (card5W + gap),
        y: curY,
        w: card5W,
        h: cardH,
        title: 'Total Unused',
        value: unusedQRs.toLocaleString(),
        subtext: `Silver: ${normalUnusedQRs} • Brass: ${goldenUnusedQRs}`,
        bgColor: '#EFF6FF',
        borderColor: '#BFDBFE',
        accentColor: '#2563EB',
        titleColor: '#1E40AF',
        valueColor: '#1D4ED8',
        subColor: '#2563EB'
      });

      drawKPICard({
        x: margin + 3 * (card5W + gap),
        y: curY,
        w: card5W,
        h: cardH,
        title: 'Duplicate Blocks',
        value: duplicateAttempts.toLocaleString(),
        subtext: `Silver: ${normalDuplicateAttempts} • Brass: ${goldenDuplicateAttempts}`,
        bgColor: '#FEF2F2',
        borderColor: '#FECACA',
        accentColor: '#DC2626',
        titleColor: '#991B1B',
        valueColor: '#B91C1C',
        subColor: '#DC2626'
      });

      drawKPICard({
        x: margin + 4 * (card5W + gap),
        y: curY,
        w: card5W,
        h: cardH,
        title: 'Attendance Rate',
        value: overallRate,
        subtext: `${verifiedQRs} of ${totalQRs} admitted`,
        bgColor: '#F5F3FF',
        borderColor: '#DDD6FE',
        accentColor: '#7C3AED',
        titleColor: '#5B21B6',
        valueColor: '#6D28D9',
        subColor: '#7C3AED'
      });

      // =========================================================================
      // 3. SECTION 2: NORMAL PASS INDIVIDUAL REPORT (QR-...)
      // =========================================================================
      curY += cardH + 12;

      doc
        .roundedRect(margin, curY, 4, 12, 2)
        .fillColor('#059669')
        .fill();
      doc
        .fillColor('#065F46')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('2. SILVER PASS INDIVIDUAL REPORT (SILVER-...)', margin + 10, curY + 1.5);
      doc
        .fillColor('#059669')
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(`Silver Pass Progression: ${normalRate}`, margin + contentWidth - 160, curY + 2, {
          width: 160,
          align: 'right'
        });

      curY += 16;
      const card4W = (contentWidth - gap * 3) / 4;

      drawKPICard({
        x: margin + 0 * (card4W + gap),
        y: curY,
        w: card4W,
        h: cardH,
        title: 'Silver Passes',
        value: normalQRs.toLocaleString(),
        subtext: 'Standard passes issued (SILVER-...)',
        bgColor: '#FFFFFF',
        borderColor: '#CBD5E1',
        accentColor: '#1E293B',
        titleColor: '#334155',
        valueColor: '#0F172A',
        subColor: '#475569'
      });

      drawKPICard({
        x: margin + 1 * (card4W + gap),
        y: curY,
        w: card4W,
        h: cardH,
        title: 'Silver Verified',
        value: normalVerifiedQRs.toLocaleString(),
        subtext: `${normalRate} Silver attendance verified`,
        bgColor: '#ECFDF5',
        borderColor: '#6EE7B7',
        accentColor: '#059669',
        titleColor: '#065F46',
        valueColor: '#047857',
        subColor: '#059669'
      });

      drawKPICard({
        x: margin + 2 * (card4W + gap),
        y: curY,
        w: card4W,
        h: cardH,
        title: 'Unused Passes',
        value: normalUnusedQRs.toLocaleString(),
        subtext: 'Awaiting standard gate scan',
        bgColor: '#FFFFFF',
        borderColor: '#CBD5E1',
        accentColor: '#0EA5E9',
        titleColor: '#334155',
        valueColor: '#0F172A',
        subColor: '#475569'
      });

      drawKPICard({
        x: margin + 3 * (card4W + gap),
        y: curY,
        w: card4W,
        h: cardH,
        title: 'Silver Duplicates',
        value: normalDuplicateAttempts.toLocaleString(),
        subtext: 'Blocked Silver re-entry scans',
        bgColor: '#FEF2F2',
        borderColor: '#FECACA',
        accentColor: '#EF4444',
        titleColor: '#991B1B',
        valueColor: '#B91C1C',
        subColor: '#DC2626'
      });

      // =========================================================================
      // 4. SECTION 3: BRASS PASS VIP INDIVIDUAL REPORT (BRASS-...)
      // =========================================================================
      curY += cardH + 12;

      doc
        .roundedRect(margin, curY, 4, 12, 2)
        .fillColor('#D97706')
        .fill();
      doc
        .fillColor('#92400E')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('3. BRASS PASS VIP INDIVIDUAL REPORT (BRASS-...)', margin + 10, curY + 1.5);
      doc
        .fillColor('#B45309')
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(`Brass VIP Progression: ${goldenRate}`, margin + contentWidth - 160, curY + 2, {
          width: 160,
          align: 'right'
        });

      curY += 16;

      drawKPICard({
        x: margin + 0 * (card4W + gap),
        y: curY,
        w: card4W,
        h: cardH,
        title: 'Brass Passes',
        value: goldenQRs.toLocaleString(),
        subtext: 'Total VIP Brass passes issued',
        bgColor: '#FFFBEB',
        borderColor: '#F59E0B',
        accentColor: '#D97706',
        titleColor: '#92400E',
        valueColor: '#78350F',
        subColor: '#B45309'
      });

      drawKPICard({
        x: margin + 1 * (card4W + gap),
        y: curY,
        w: card4W,
        h: cardH,
        title: 'Brass Verified',
        value: goldenVerifiedQRs.toLocaleString(),
        subtext: `${goldenRate} VIP attendance verified`,
        bgColor: '#FEF3C7',
        borderColor: '#D97706',
        accentColor: '#B45309',
        titleColor: '#78350F',
        valueColor: '#78350F',
        subColor: '#92400E'
      });

      drawKPICard({
        x: margin + 2 * (card4W + gap),
        y: curY,
        w: card4W,
        h: cardH,
        title: 'Unused Passes',
        value: goldenUnusedQRs.toLocaleString(),
        subtext: 'Awaiting first VIP entry scan',
        bgColor: '#FFFBEB',
        borderColor: '#FCD34D',
        accentColor: '#F59E0B',
        titleColor: '#92400E',
        valueColor: '#78350F',
        subColor: '#B45309'
      });

      drawKPICard({
        x: margin + 3 * (card4W + gap),
        y: curY,
        w: card4W,
        h: cardH,
        title: 'Brass Duplicates',
        value: goldenDuplicateAttempts.toLocaleString(),
        subtext: 'Blocked VIP re-entry scans',
        bgColor: '#FFFBEB',
        borderColor: '#F59E0B',
        accentColor: '#DC2626',
        titleColor: '#92400E',
        valueColor: '#991B1B',
        subColor: '#B45309'
      });

      // =========================================================================
      // 5. SECTION 4: SECURITY & VERIFICATION BREAKDOWN TABLE
      // =========================================================================
      curY += cardH + 14;

      doc
        .roundedRect(margin, curY, 4, 12, 2)
        .fillColor('#334155')
        .fill();
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('4. SECURITY & VERIFICATION PROTOCOL BREAKDOWN', margin + 10, curY + 1.5);

      curY += 16;

      const col1W = 205;
      const col2W = 65;
      const col3W = 65;
      const col4W = contentWidth - col1W - col2W - col3W;
      const rowH = 19;

      // Table Header
      doc
        .roundedRect(margin, curY, contentWidth, rowH + 2, 5)
        .fillColor('#1E293B')
        .fill();

      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(7.2);
      doc.text('VERIFICATION CATEGORY', margin + 10, curY + 6, { width: col1W - 14 });
      doc.text('COUNT', margin + col1W, curY + 6, { width: col2W, align: 'center' });
      doc.text('SHARE / RATE', margin + col1W + col2W, curY + 6, { width: col3W, align: 'center' });
      doc.text('SECURITY PROTOCOL APPLIED', margin + col1W + col2W + col3W + 8, curY + 6, {
        width: col4W - 14
      });

      curY += rowH + 2;

      const breakdownRows = [
        {
          label: 'Verified (First Time — Combined All Passes)',
          count: verifiedQRs.toLocaleString(),
          rate: overallRate,
          protocol: "Atomic UPDATE status = 'VERIFIED'",
          bg: '#F0FDF4',
          textColor: '#065F46'
        },
        {
          label: '   • Silver Passes Verified (SILVER-...)',
          count: normalVerifiedQRs.toLocaleString(),
          rate: normalRate,
          protocol: 'Standard Admission (Green Verification Screen)',
          bg: '#FFFFFF',
          textColor: '#047857'
        },
        {
          label: '   • Brass Passes Verified (BRASS-...)',
          count: goldenVerifiedQRs.toLocaleString(),
          rate: goldenRate,
          protocol: 'VIP Priority Admission (Gold Verification Screen)',
          bg: '#FFFBEB',
          textColor: '#92400E'
        },
        {
          label: 'Unused Passes (Silver + Brass Pending Entry)',
          count: unusedQRs.toLocaleString(),
          rate: totalQRs > 0 ? `${((unusedQRs / totalQRs) * 100).toFixed(1)}%` : '0.0%',
          protocol: `Silver Unused: ${normalUnusedQRs}  |  Brass Unused: ${goldenUnusedQRs}`,
          bg: '#F8FAFC',
          textColor: '#1E40AF'
        },
        {
          label: 'Duplicate Scan Attempts Blocked',
          count: duplicateAttempts.toLocaleString(),
          rate: totalQRs > 0 ? `${((duplicateAttempts / totalQRs) * 100).toFixed(1)}%` : '0.0%',
          protocol: `Immediate Rejection (Silver: ${normalDuplicateAttempts} • Brass: ${goldenDuplicateAttempts})`,
          bg: '#FEF2F2',
          textColor: '#B91C1C'
        },
        {
          label: 'Invalid / Tampered Tokens Rejected',
          count: invalidScans.toLocaleString(),
          rate: '—',
          protocol: 'Denied — No matching SHA-256 cryptographic signature',
          bg: '#FFFFFF',
          textColor: '#B45309'
        },
        {
          label: 'Revoked Passes (Administrative Cancellation)',
          count: revokedQRs.toLocaleString(),
          rate: '—',
          protocol: 'Blocked permanently by Chief Administrator',
          bg: '#F8FAFC',
          textColor: '#475569'
        }
      ];

      breakdownRows.forEach((r) => {
        doc
          .rect(margin, curY, contentWidth, rowH)
          .fillColor(r.bg)
          .fill();
        doc
          .rect(margin, curY, contentWidth, rowH)
          .lineWidth(0.4)
          .strokeColor('#E2E8F0')
          .stroke();

        doc
          .fillColor(r.textColor)
          .font('Helvetica-Bold')
          .fontSize(7.2)
          .text(r.label, margin + 10, curY + 5.5, { width: col1W - 14, ellipsis: true });

        doc
          .fillColor(r.textColor)
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .text(r.count, margin + col1W, curY + 5.5, { width: col2W, align: 'center' });

        doc
          .fillColor('#334155')
          .font('Helvetica-Bold')
          .fontSize(7.2)
          .text(r.rate, margin + col1W + col2W, curY + 5.5, { width: col3W, align: 'center' });

        doc
          .fillColor('#475569')
          .font('Helvetica')
          .fontSize(7)
          .text(r.protocol, margin + col1W + col2W + col3W + 8, curY + 5.5, {
            width: col4W - 14,
            ellipsis: true
          });

        curY += rowH;
      });

      // =========================================================================
      // 6. SECTION 5: ENTRANCE OFFICER PRODUCTIVITY TABLE
      // =========================================================================
      curY += 14;

      doc
        .roundedRect(margin, curY, 4, 12, 2)
        .fillColor('#0F172A')
        .fill();
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('5. ENTRANCE OFFICER PRODUCTIVITY (SILVER & BRASS PASS SCANS)', margin + 10, curY + 1.5);

      curY += 16;

      const sCol1 = 165;
      const sCol2 = 105;
      const sCol3 = 90;
      const sCol4 = 90;
      const sCol5 = contentWidth - sCol1 - sCol2 - sCol3 - sCol4;

      doc
        .roundedRect(margin, curY, contentWidth, rowH + 2, 5)
        .fillColor('#0F172A')
        .fill();

      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(7.2);
      doc.text('OFFICER NAME', margin + 10, curY + 6, { width: sCol1 - 14 });
      doc.text('USERNAME', margin + sCol1, curY + 6, { width: sCol2 });
      doc.text('SILVER VERIFIED', margin + sCol1 + sCol2, curY + 6, {
        width: sCol3,
        align: 'center'
      });
      doc.text('BRASS VERIFIED', margin + sCol1 + sCol2 + sCol3, curY + 6, {
        width: sCol4,
        align: 'center'
      });
      doc.text('TOTAL VERIFIED', margin + sCol1 + sCol2 + sCol3 + sCol4, curY + 6, {
        width: sCol5,
        align: 'center'
      });

      curY += rowH + 2;

      const scannersToRender =
        Array.isArray(topScanners) && topScanners.length > 0
          ? topScanners.slice(0, 5)
          : [
              {
                full_name: 'Gate 1 Entrance Officer',
                username: 'scanner1',
                normal_verified_count: normalVerifiedQRs,
                golden_verified_count: goldenVerifiedQRs,
                verified_count: verifiedQRs
              }
            ];

      scannersToRender.forEach((sc, idx) => {
        const rowBg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
        doc
          .rect(margin, curY, contentWidth, rowH)
          .fillColor(rowBg)
          .fill();
        doc
          .rect(margin, curY, contentWidth, rowH)
          .lineWidth(0.4)
          .strokeColor('#E2E8F0')
          .stroke();

        const normCnt = sc.normal_verified_count ?? Math.max(0, (sc.verified_count || 0) - (sc.golden_verified_count || 0));
        const goldCnt = sc.golden_verified_count ?? 0;
        const totCnt = sc.verified_count ?? normCnt + goldCnt;

        doc
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .text(sc.full_name || 'Entrance Officer', margin + 10, curY + 5.5, {
            width: sCol1 - 14,
            ellipsis: true
          });

        doc
          .fillColor('#64748B')
          .font('Helvetica')
          .fontSize(7.2)
          .text(`${sc.username || 'scanner'}`, margin + sCol1, curY + 5.5, {
            width: sCol2,
            ellipsis: true
          });

        doc
          .fillColor('#047857')
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .text(String(normCnt), margin + sCol1 + sCol2, curY + 5.5, {
            width: sCol3,
            align: 'center'
          });

        doc
          .fillColor('#B45309')
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .text(String(goldCnt), margin + sCol1 + sCol2 + sCol3, curY + 5.5, {
            width: sCol4,
            align: 'center'
          });

        doc
          .fillColor('#059669')
          .font('Helvetica-Bold')
          .fontSize(8)
          .text(String(totCnt), margin + sCol1 + sCol2 + sCol3 + sCol4, curY + 5.5, {
            width: sCol5,
            align: 'center'
          });

        curY += rowH;
      });

      // =========================================================================
      // 7. FOOTER: AUTHORITY & MURUGAN SOLUTIONS BRANDING + SIGN-OFF
      // =========================================================================
      const footerY = Math.max(curY + 18, 742);

      doc
        .moveTo(margin, footerY)
        .lineTo(margin + contentWidth, footerY)
        .lineWidth(0.7)
        .strokeColor('#CBD5E1')
        .stroke();

      // Left block: Official Authority + Nagapattinam (no Murugan Solutions logo in Reports)
      doc
        .fillColor('#000000')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('The Superintendent of Police (SP)', margin, footerY + 14);

      doc
        .fillColor('#000000')
        .font('Helvetica-Bold')
        .fontSize(8)
        .text('Nagapattinam', margin, footerY + 26);

      // Center & Right Signature Blocks
      const sig1X = margin + 220;
      const sig2X = margin + 390;

      doc
        .moveTo(sig1X, footerY + 38)
        .lineTo(sig1X + 130, footerY + 38)
        .lineWidth(0.8)
        .strokeColor('#94A3B8')
        .stroke();
      doc
        .fillColor('#334155')
        .font('Helvetica-Bold')
        .fontSize(7.2)
        .text('Security Officer Signoff', sig1X, footerY + 43, { width: 130, align: 'center' });
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(6.5)
        .text('Nagapattinam District Police', sig1X, footerY + 53, { width: 130, align: 'center' });

      doc
        .moveTo(sig2X, footerY + 38)
        .lineTo(sig2X + 130, footerY + 38)
        .lineWidth(0.8)
        .strokeColor('#94A3B8')
        .stroke();
      doc
        .fillColor('#334155')
        .font('Helvetica-Bold')
        .fontSize(7.2)
        .text('Event Director Signoff', sig2X, footerY + 43, { width: 130, align: 'center' });
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(6.5)
        .text('MS VERIX Audit System', sig2X, footerY + 53, { width: 130, align: 'center' });

      doc.end();

      if (writeStream) {
        writeStream.on('finish', () => resolve(outputPath));
        writeStream.on('error', (err) => reject(err));
      } else {
        resolve();
      }
    } catch (err) {
      reject(err);
    }
  });
};
