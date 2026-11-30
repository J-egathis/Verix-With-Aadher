-- ============================================================================
-- MS VERIX – Hostinger phpMyAdmin Full Database & Security Upgrade SQL
-- Database: u154277914_Nagore_410
-- ============================================================================

SET FOREIGN_KEY_CHECKS = 0;

-- 1. Upgrade users table with SUPER_ADMIN role, Single-Device Session Lock & Nullable plain_password
ALTER TABLE `users`
  MODIFY COLUMN `role` ENUM('SUPER_ADMIN', 'ADMIN', 'SCANNER') NOT NULL DEFAULT 'SCANNER',
  ADD COLUMN IF NOT EXISTS `plain_password` VARCHAR(100) NULL DEFAULT NULL AFTER `password_hash`,
  ADD COLUMN IF NOT EXISTS `active_session_id` VARCHAR(64) NULL DEFAULT NULL AFTER `is_active`;

UPDATE `users`
SET `role` = 'SUPER_ADMIN',
    `full_name` = 'Super Administrator',
    `plain_password` = NULL
WHERE LOWER(`username`) = 'msverix';

UPDATE `users` SET `plain_password` = NULL WHERE `role` IN ('ADMIN', 'SUPER_ADMIN');

-- 2. Upgrade qr_codes table: Add pass_type & Migrate QR- -> SILVER- and GOLD- -> BRASS-
ALTER TABLE `qr_codes`
  ADD COLUMN IF NOT EXISTS `pass_type` ENUM('NORMAL', 'GOLDEN') NOT NULL DEFAULT 'NORMAL' AFTER `qr_number`,
  ADD INDEX IF NOT EXISTS `idx_qr_event_passtype_status` (`event_id`, `pass_type`, `status`);

UPDATE `qr_codes`
SET `qr_number` = CONCAT(
  'SILVER-',
  CASE
    WHEN CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED) < 10000
      THEN LPAD(CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED), 4, '0')
    ELSE CAST(CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED) AS CHAR)
  END
)
WHERE `qr_number` LIKE 'QR-%';

UPDATE `qr_codes`
SET `qr_number` = CONCAT(
  'BRASS-',
  CASE
    WHEN CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED) < 1000
      THEN LPAD(CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED), 3, '0')
    ELSE CAST(CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED) AS CHAR)
  END
)
WHERE `qr_number` LIKE 'GOLD-%';

UPDATE `qr_codes`
SET `pass_type` = CASE
  WHEN `qr_number` LIKE 'BRASS-%' OR `qr_number` LIKE 'GOLD-%' THEN 'GOLDEN'
  ELSE 'NORMAL'
END;

-- 3. Upgrade verification_logs table & Migrate QR- -> SILVER- and GOLD- -> BRASS-
ALTER TABLE `verification_logs`
  MODIFY COLUMN `scanner_id` INT NULL,
  ADD COLUMN IF NOT EXISTS `scanner_name` VARCHAR(100) NULL AFTER `scanner_id`,
  ADD COLUMN IF NOT EXISTS `pass_type` ENUM('NORMAL', 'GOLDEN') NOT NULL DEFAULT 'NORMAL' AFTER `qr_number`,
  ADD INDEX IF NOT EXISTS `idx_logs_event_result_qr` (`event_id`, `scan_result`, `qr_number`);

UPDATE `verification_logs`
SET `qr_number` = CONCAT(
  'SILVER-',
  CASE
    WHEN CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED) < 10000
      THEN LPAD(CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED), 4, '0')
    ELSE CAST(CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED) AS CHAR)
  END
)
WHERE `qr_number` LIKE 'QR-%';

UPDATE `verification_logs`
SET `qr_number` = CONCAT(
  'BRASS-',
  CASE
    WHEN CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED) < 1000
      THEN LPAD(CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED), 3, '0')
    ELSE CAST(CAST(SUBSTRING_INDEX(`qr_number`, '-', -1) AS UNSIGNED) AS CHAR)
  END
)
WHERE `qr_number` LIKE 'GOLD-%';

UPDATE `verification_logs`
SET `pass_type` = CASE
  WHEN `qr_number` LIKE 'BRASS-%' OR `qr_number` LIKE 'GOLD-%' THEN 'GOLDEN'
  ELSE 'NORMAL'
END;

UPDATE `verification_logs` vl
JOIN `users` u ON vl.`scanner_id` = u.`id`
SET vl.`scanner_name` = u.`full_name`
WHERE vl.`scanner_name` IS NULL;

-- 4. Re-sequence qr_codes.id cleanly starting from 1, 2, 3, 4...
UPDATE `verification_logs` SET `qr_code_id` = NULL;
SET @row_num = 0;
UPDATE `qr_codes` SET `id` = (@row_num := @row_num + 1) ORDER BY `id` ASC;
ALTER TABLE `qr_codes` AUTO_INCREMENT = 1;

-- 5. Re-link verification_logs.qr_code_id to the updated qr_codes.id
UPDATE `verification_logs` vl
JOIN `qr_codes` q ON vl.`event_id` = q.`event_id` AND vl.`qr_number` = q.`qr_number`
SET vl.`qr_code_id` = q.`id`;

SET FOREIGN_KEY_CHECKS = 1;
