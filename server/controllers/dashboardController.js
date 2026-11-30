import pool from '../config/database.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { getOnlineScannerCount } from '../utils/sessionTracker.js';

/**
 * Get comprehensive dashboard statistics (Parallelized for <20ms speed)
 * GET /api/dashboard/stats
 * Optional query: ?eventId=1
 */
export const getDashboardStats = async (req, res) => {
  try {
    const eventId = req.query.eventId ? parseInt(req.query.eventId, 10) : null;

    let eventFilter = '';
    const eventParams = [];
    if (eventId) {
      eventFilter = 'WHERE event_id = ?';
      eventParams.push(eventId);
    }

    let logFilter = 'WHERE 1=1';
    const logParams = [];
    if (eventId) {
      logFilter += ' AND event_id = ?';
      logParams.push(eventId);
    }

    let scannerLeaderFilter = "WHERE vl.scan_result = 'VERIFIED'";
    const scannerLeaderParams = [];
    if (eventId) {
      scannerLeaderFilter += ' AND vl.event_id = ?';
      scannerLeaderParams.push(eventId);
    }

    let recentFilter = 'WHERE 1=1';
    const recentParams = [];
    if (eventId) {
      recentFilter += ' AND vl.event_id = ?';
      recentParams.push(eventId);
    }

    // Run all queries in parallel with Promise.all for maximum speed
    const [[qrStats], [logStats], [topScanners], [recentActivity]] = await Promise.all([
      pool.query(
        `SELECT 
          COUNT(id) AS total_qrs,
          COALESCE(SUM(CASE WHEN pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%' THEN 1 ELSE 0 END), 0) AS golden_qrs,
          COALESCE(SUM(CASE WHEN pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%' THEN 1 ELSE 0 END), 0) AS normal_qrs,
          COALESCE(SUM(CASE WHEN status = 'VERIFIED' THEN 1 ELSE 0 END), 0) AS verified_qrs,
          COALESCE(SUM(CASE WHEN status = 'VERIFIED' AND (pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%') THEN 1 ELSE 0 END), 0) AS golden_verified_qrs,
          COALESCE(SUM(CASE WHEN status = 'VERIFIED' AND pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%' THEN 1 ELSE 0 END), 0) AS normal_verified_qrs,
          COALESCE(SUM(CASE WHEN status = 'UNUSED' THEN 1 ELSE 0 END), 0) AS unused_qrs,
          COALESCE(SUM(CASE WHEN status = 'UNUSED' AND (pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%') THEN 1 ELSE 0 END), 0) AS golden_unused_qrs,
          COALESCE(SUM(CASE WHEN status = 'UNUSED' AND pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%' THEN 1 ELSE 0 END), 0) AS normal_unused_qrs,
          COALESCE(SUM(CASE WHEN status = 'REVOKED' THEN 1 ELSE 0 END), 0) AS revoked_qrs
         FROM qr_codes ${eventFilter}`,
        eventParams
      ),
      pool.query(
        `SELECT 
          COUNT(*) AS total_scans_logged,
          COALESCE(SUM(CASE WHEN scan_result = 'VERIFIED' THEN 1 ELSE 0 END), 0) AS total_verified_logs,
          COALESCE(SUM(CASE WHEN scan_result = 'ALREADY_USED' THEN 1 ELSE 0 END), 0) AS duplicate_attempts,
          COALESCE(SUM(CASE WHEN scan_result = 'ALREADY_USED' AND (pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%') THEN 1 ELSE 0 END), 0) AS golden_duplicate_attempts,
          COALESCE(SUM(CASE WHEN scan_result = 'ALREADY_USED' AND (qr_number IS NULL OR (pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%')) THEN 1 ELSE 0 END), 0) AS normal_duplicate_attempts,
          COALESCE(SUM(CASE WHEN scan_result = 'INVALID' THEN 1 ELSE 0 END), 0) AS invalid_scans,
          COALESCE(SUM(CASE WHEN scan_result = 'REVOKED' THEN 1 ELSE 0 END), 0) AS revoked_scans
         FROM verification_logs ${logFilter}`,
        logParams
      ),
      pool.query(
        `SELECT 
          u.id, u.full_name, u.username,
          COUNT(vl.id) AS verified_count,
          COALESCE(SUM(CASE WHEN vl.pass_type = 'GOLDEN' OR vl.qr_number LIKE 'BRASS-%' OR vl.qr_number LIKE 'GOLD-%' THEN 1 ELSE 0 END), 0) AS golden_verified_count,
          COALESCE(SUM(CASE WHEN vl.qr_number IS NULL OR (vl.pass_type != 'GOLDEN' AND vl.qr_number NOT LIKE 'BRASS-%' AND vl.qr_number NOT LIKE 'GOLD-%') THEN 1 ELSE 0 END), 0) AS normal_verified_count
         FROM verification_logs vl
         JOIN users u ON vl.scanner_id = u.id
         ${scannerLeaderFilter}
         GROUP BY u.id, u.full_name, u.username
         ORDER BY verified_count DESC
         LIMIT 5`,
        scannerLeaderParams
      ),
      pool.query(
        `SELECT 
          vl.id, vl.scan_result, vl.qr_number, vl.scanned_at, vl.notes,
          CASE WHEN vl.pass_type = 'GOLDEN' OR vl.qr_number LIKE 'BRASS-%' OR vl.qr_number LIKE 'GOLD-%' THEN 'GOLDEN' ELSE 'NORMAL' END AS pass_type,
          e.name AS event_name,
          COALESCE(u.full_name, vl.scanner_name, 'Entrance Officer') AS scanner_name
         FROM verification_logs vl
         LEFT JOIN events e ON vl.event_id = e.id
         LEFT JOIN users u ON vl.scanner_id = u.id
         ${recentFilter}
         ORDER BY vl.scanned_at DESC
         LIMIT 12`,
        recentParams
      )
    ]);

    const total = parseInt(qrStats[0]?.total_qrs, 10) || 0;
    const goldenQRs = parseInt(qrStats[0]?.golden_qrs, 10) || 0;
    const normalQRs = parseInt(qrStats[0]?.normal_qrs, 10) || 0;
    const verified = parseInt(qrStats[0]?.verified_qrs, 10) || 0;
    const goldenVerifiedQRs = parseInt(qrStats[0]?.golden_verified_qrs, 10) || 0;
    const normalVerifiedQRs = parseInt(qrStats[0]?.normal_verified_qrs, 10) || 0;
    const unused = parseInt(qrStats[0]?.unused_qrs, 10) || 0;
    const goldenUnusedQRs = parseInt(qrStats[0]?.golden_unused_qrs, 10) || 0;
    const normalUnusedQRs = parseInt(qrStats[0]?.normal_unused_qrs, 10) || 0;
    const duplicates = parseInt(logStats[0]?.duplicate_attempts, 10) || 0;
    const goldenDuplicateAttempts = parseInt(logStats[0]?.golden_duplicate_attempts, 10) || 0;
    const normalDuplicateAttempts = parseInt(logStats[0]?.normal_duplicate_attempts, 10) || 0;
    const verifiedRate = total > 0 ? ((verified / total) * 100).toFixed(1) : '0.0';
    const normalVerificationRate =
      normalQRs > 0 ? ((normalVerifiedQRs / normalQRs) * 100).toFixed(1) : '0.0';
    const goldenVerificationRate =
      goldenQRs > 0 ? ((goldenVerifiedQRs / goldenQRs) * 100).toFixed(1) : '0.0';

    return successResponse(res, {
      summary: {
        totalQRs: total,
        goldenQRs,
        normalQRs,
        verifiedQRs: verified,
        goldenVerifiedQRs,
        normalVerifiedQRs,
        unusedQRs: unused,
        goldenUnusedQRs,
        normalUnusedQRs,
        revokedQRs: parseInt(qrStats[0]?.revoked_qrs, 10) || 0,
        duplicateAttempts: duplicates,
        goldenDuplicateAttempts,
        normalDuplicateAttempts,
        invalidScans: parseInt(logStats[0]?.invalid_scans, 10) || 0,
        activeScanners: getOnlineScannerCount(),
        verificationRate: `${verifiedRate}%`,
        normalVerificationRate: `${normalVerificationRate}%`,
        goldenVerificationRate: `${goldenVerificationRate}%`
      },
      hourlyTrends: [],
      topScanners,
      recentActivity
    }, 'Dashboard statistics retrieved');
  } catch (error) {
    console.error('Dashboard stats error:', error);
    return errorResponse(res, 'Failed to fetch dashboard statistics', 500);
  }
};
