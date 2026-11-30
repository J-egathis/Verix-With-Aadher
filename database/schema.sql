-- MS VERIX – Event Verification System
-- Full Upgraded Database Schema (Normal Pass + Golden Pass + Security Audit)

-- 1. Users Table
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    plain_password VARCHAR(100) NULL DEFAULT NULL,
    role ENUM('SUPER_ADMIN', 'ADMIN', 'SCANNER') NOT NULL DEFAULT 'SCANNER',
    full_name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    active_session_id VARCHAR(64) NULL DEFAULT NULL,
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
    require_aadhaar BOOLEAN NOT NULL DEFAULT TRUE,
    created_by INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_events_status (status),
    INDEX idx_events_date (event_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. QR Codes Table (Supports Silver Pass + Brass Pass + Aadhaar & Selfie Binding)
CREATE TABLE IF NOT EXISTS qr_codes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    event_id INT NOT NULL,
    qr_number VARCHAR(30) NOT NULL,
    pass_type ENUM('NORMAL', 'GOLDEN') NOT NULL DEFAULT 'NORMAL',
    token_hash CHAR(64) NOT NULL UNIQUE,
    status ENUM('UNUSED', 'VERIFIED', 'REVOKED') NOT NULL DEFAULT 'UNUSED',
    holder_name VARCHAR(120) NULL DEFAULT NULL,
    aadhaar_encrypted VARCHAR(255) NULL DEFAULT NULL,
    aadhaar_masked VARCHAR(20) NULL DEFAULT NULL,
    aadhaar_hash CHAR(64) NULL DEFAULT NULL,
    aadhaar_photo_path VARCHAR(255) NULL DEFAULT NULL,
    selfie_photo_path VARCHAR(255) NULL DEFAULT NULL,
    aadhaar_bound_at DATETIME NULL DEFAULT NULL,
    aadhaar_bound_by INT NULL DEFAULT NULL,
    verified_at DATETIME NULL,
    verified_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (aadhaar_bound_by) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE KEY uq_event_qr_number (event_id, qr_number),
    UNIQUE KEY uq_event_aadhaar_hash (event_id, aadhaar_hash),
    INDEX idx_qr_token_hash (token_hash),
    INDEX idx_qr_status (status),
    INDEX idx_qr_event_status (event_id, status),
    INDEX idx_qr_event_passtype_status (event_id, pass_type, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Verification Logs Table (Immutable Audit Trail with Officer Name & Aadhaar Preservation)
CREATE TABLE IF NOT EXISTS verification_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    event_id INT NULL,
    qr_code_id INT NULL,
    scanner_id INT NULL,
    scanner_name VARCHAR(100) NULL,
    scan_result ENUM('VERIFIED', 'ALREADY_USED', 'INVALID', 'REVOKED', 'ID_MISMATCH', 'AADHAAR_UNLINKED') NOT NULL,
    scanned_token_hash CHAR(64) NOT NULL,
    qr_number VARCHAR(30) NULL,
    pass_type ENUM('NORMAL', 'GOLDEN') NOT NULL DEFAULT 'NORMAL',
    holder_name VARCHAR(120) NULL DEFAULT NULL,
    aadhaar_masked VARCHAR(20) NULL DEFAULT NULL,
    notes VARCHAR(255) NULL,
    ip_address VARCHAR(45) NULL,
    user_agent VARCHAR(255) NULL,
    scanned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL,
    FOREIGN KEY (qr_code_id) REFERENCES qr_codes(id) ON DELETE SET NULL,
    FOREIGN KEY (scanner_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_logs_event (event_id),
    INDEX idx_logs_scanner (scanner_id),
    INDEX idx_logs_result (scan_result),
    INDEX idx_logs_scanned_at (scanned_at),
    INDEX idx_logs_event_result_qr (event_id, scan_result, qr_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
