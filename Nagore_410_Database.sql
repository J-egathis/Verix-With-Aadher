-- =====================================================================
-- MS VERIX – Event Verification System
-- Database Setup & 1,000 QR Passes Seed for Hostinger phpMyAdmin
-- Database: u154277914_Nagore_410 (or Nagore_410)
-- =====================================================================

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS verification_logs;
DROP TABLE IF EXISTS qr_codes;
DROP TABLE IF EXISTS events;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

-- 1. Users Table
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('ADMIN', 'SCANNER') NOT NULL DEFAULT 'SCANNER',
    full_name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_role (role),
    INDEX idx_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Events Table
CREATE TABLE IF NOT EXISTS events (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    venue VARCHAR(150) NOT NULL,
    event_date DATETIME NOT NULL,
    status ENUM('ACTIVE', 'COMPLETED', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
    created_by INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_events_status (status),
    INDEX idx_events_date (event_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. QR Codes Table
CREATE TABLE IF NOT EXISTS qr_codes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    event_id INT NOT NULL,
    qr_number VARCHAR(30) NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    status ENUM('UNUSED', 'VERIFIED', 'REVOKED') NOT NULL DEFAULT 'UNUSED',
    verified_at DATETIME NULL,
    verified_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE KEY uq_event_qr_number (event_id, qr_number),
    INDEX idx_qr_token_hash (token_hash),
    INDEX idx_qr_status (status),
    INDEX idx_qr_event_status (event_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Verification Logs Table
CREATE TABLE IF NOT EXISTS verification_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    event_id INT NULL,
    qr_code_id INT NULL,
    scanner_id INT NOT NULL,
    scan_result ENUM('VERIFIED', 'ALREADY_USED', 'INVALID', 'REVOKED') NOT NULL,
    scanned_token_hash CHAR(64) NOT NULL,
    qr_number VARCHAR(30) NULL,
    notes VARCHAR(255) NULL,
    ip_address VARCHAR(45) NULL,
    user_agent VARCHAR(255) NULL,
    scanned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (qr_code_id) REFERENCES qr_codes(id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (scanner_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    INDEX idx_logs_event (event_id),
    INDEX idx_logs_scanner (scanner_id),
    INDEX idx_logs_result (scan_result),
    INDEX idx_logs_scanned_at (scanned_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Seed Default Accounts (Password for all: Password123!)
INSERT INTO users (id, username, email, password_hash, role, full_name, is_active) VALUES
(1, 'admin', 'admin@verix.com', '$2a$10$PsEYdvVJfYWkzGNVeMi/SuTpwjUVVrhpVhDHE5y3PqHvGilMKKLJK', 'ADMIN', 'Chief Administrator', 1),
(2, 'scanner1', 'scanner1@verix.com', '$2a$10$PsEYdvVJfYWkzGNVeMi/SuTpwjUVVrhpVhDHE5y3PqHvGilMKKLJK', 'SCANNER', 'Gate 1 Entrance Officer', 1),
(3, 'scanner2', 'scanner2@verix.com', '$2a$10$PsEYdvVJfYWkzGNVeMi/SuTpwjUVVrhpVhDHE5y3PqHvGilMKKLJK', 'SCANNER', 'VIP West Wing Officer', 1);

-- 6. Seed Official Event: Nagore 470th Grand Annual Kanduri Festival
INSERT INTO events (id, name, description, venue, event_date, status, created_by) VALUES
(1, 'Nagore 470th Grand Annual Kanduri Festival', 'The Superintendent of Police (SP) for Nagapattinam District — Official Event Security Verification', 'Nagore Dargah', DATE_ADD(NOW(), INTERVAL 3 DAY), 'ACTIVE', 1);

-- 7. Seed 1,000 Official QR Passes (QR-0001 to QR-1000)
INSERT INTO qr_codes (event_id, qr_number, token_hash, status)
SELECT
    1 AS event_id,
    CONCAT('QR-', LPAD(n.num, 4, '0')) AS qr_number,
    SHA2(CONCAT('MS-VERIX-NAGORE-470-1-QR-', LPAD(n.num, 4, '0'), '-OFFICIAL'), 256) AS token_hash,
    'UNUSED' AS status
FROM (
    SELECT (a.d + b.d * 10 + c.d * 100 + 1) AS num
    FROM (SELECT 0 AS d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) a
    CROSS JOIN (SELECT 0 AS d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) b
    CROSS JOIN (SELECT 0 AS d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) c
) n
ORDER BY n.num ASC;
