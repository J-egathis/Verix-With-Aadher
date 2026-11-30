import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import pool from '../config/database.js';
import { generateBulkQRCodes } from '../services/qrService.js';
import { validateStrongPassword } from '../utils/passwordValidator.js';

dotenv.config();

const seedDatabase = async () => {
  console.log(' Starting MS VERIX secure database seeding...');

  try {
    const superAdminUser = (process.env.SUPER_ADMIN_USERNAME || 'MSVERIX').trim();
    const superAdminPwd =
      process.env.SUPER_ADMIN_PASSWORD?.trim() || `Verix@${crypto.randomBytes(4).toString('hex')}1A`;

    const adminUser = (process.env.ADMIN_USERNAME || 'Admin').trim();
    const adminPwd =
      process.env.ADMIN_PASSWORD?.trim() || `Verix@${crypto.randomBytes(4).toString('hex')}2B`;

    const scannerUser = (process.env.SCANNER_USERNAME || 'Scanner').trim();
    const scannerPwd =
      process.env.SCANNER_DEFAULT_PASSWORD?.trim() || `Verix@${crypto.randomBytes(4).toString('hex')}3C`;

    for (const [label, pwd] of [
      ['SUPER_ADMIN_PASSWORD', superAdminPwd],
      ['ADMIN_PASSWORD', adminPwd],
      ['SCANNER_DEFAULT_PASSWORD', scannerPwd]
    ]) {
      const check = validateStrongPassword(pwd);
      if (!check.valid) {
        throw new Error(`${label} failed complexity policy: ${check.message}`);
      }
    }

    const superAdminPasswordHash = await bcrypt.hash(superAdminPwd, 12);
    const adminPasswordHash = await bcrypt.hash(adminPwd, 12);
    const scannerPasswordHash = await bcrypt.hash(scannerPwd, 12);

    console.log(' Seeding Super Admin, Chief Admin & Official Scanner accounts...');
    const users = [
      {
        username: superAdminUser,
        email: 'superadmin@verix.com',
        password_hash: superAdminPasswordHash,
        plain_password: null,
        role: 'SUPER_ADMIN',
        full_name: 'Super Administrator'
      },
      {
        username: adminUser,
        email: 'admin@verix.com',
        password_hash: adminPasswordHash,
        plain_password: null,
        role: 'ADMIN',
        full_name: 'Chief Administrator'
      },
      {
        username: scannerUser,
        email: 'scanner@verix.com',
        password_hash: scannerPasswordHash,
        plain_password: scannerPwd,
        role: 'SCANNER',
        full_name: 'Entrance Scanner Officer'
      }
    ];

    for (const u of users) {
      await pool.query(
        `INSERT INTO users (username, email, password_hash, plain_password, role, full_name, is_active)
         VALUES (?, ?, ?, ?, ?, ?, TRUE)
         ON DUPLICATE KEY UPDATE 
            username = VALUES(username),
            role = VALUES(role),
            full_name = VALUES(full_name),
            password_hash = VALUES(password_hash),
            plain_password = VALUES(plain_password),
            is_active = TRUE`,
        [u.username, u.email, u.password_hash, u.plain_password, u.role, u.full_name]
      );
    }

    const [adminRows] = await pool.query(
      "SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1"
    );
    const adminId = adminRows[0].id;

    const [existingEvent] = await pool.query(
      "SELECT id FROM events WHERE name = 'Nagore 470th Grand Annual Kanduri Festival' LIMIT 1"
    );

    let eventId;
    if (existingEvent.length === 0) {
      const eventDate = new Date();
      eventDate.setDate(eventDate.getDate() + 3);
      const [eventResult] = await pool.query(
        `INSERT INTO events (name, description, venue, event_date, status, created_by)
         VALUES (?, ?, ?, ?, 'ACTIVE', ?)`,
        [
          'Nagore 470th Grand Annual Kanduri Festival',
          'The Superintendent of Police (SP) for Nagapattinam District — Official Security Verification',
          'Nagore Dargah',
          eventDate,
          adminId
        ]
      );
      eventId = eventResult.insertId;
    } else {
      eventId = existingEvent[0].id;
    }

    const [qrCount] = await pool.query(
      'SELECT COUNT(*) AS total FROM qr_codes WHERE event_id = ?',
      [eventId]
    );
    if (qrCount[0].total === 0) {
      await generateBulkQRCodes(eventId, 50);
    }

    console.log(' Secure database seed complete!');
    process.exit(0);
  } catch (error) {
    console.error(' Database seeding failed:', error);
    process.exit(1);
  }
};

seedDatabase();
