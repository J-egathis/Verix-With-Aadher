import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'verix_db',
  waitForConnections: true,
  connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT || '20', 10),
  connectTimeout: 20000,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  timezone: '+05:30',
  dateStrings: true
});

// Ensure every MySQL connection session uses Indian Standard Time (+05:30)
if (pool.pool && typeof pool.pool.on === 'function') {
  pool.pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+05:30'", () => {});
  });
}

// Helper to get exact current Indian Standard Time (IST +05:30) formatted for MySQL 'YYYY-MM-DD HH:mm:ss'
export const getISTDateTimeString = (date = new Date()) => {
  const istMs = date.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 19).replace('T', ' ');
};

// Test connection on startup
export const testDatabaseConnection = async () => {
  try {
    const connection = await pool.getConnection();
    console.log(' Connected to MySQL database:', process.env.DB_NAME || 'verix_db');
    connection.release();
    return true;
  } catch (error) {
    console.error(' MySQL Connection Error:', error.message);
    throw error;
  }
};

export default pool;
