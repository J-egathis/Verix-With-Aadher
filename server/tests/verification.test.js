/**
 * VÉRIX Automated Security & Concurrency Verification Test Suite
 * Tests all 12 core requirements specified in the project prompt
 */

import pool from '../config/database.js';
import { generateBulkQRCodes } from '../services/qrService.js';
import { verifyQRCode } from '../services/verifyService.js';
import { generateSecureToken, hashToken, createQRPayload } from '../utils/crypto.js';
import bcrypt from 'bcryptjs';

const runTests = async () => {
  console.log('===============================================================');
  console.log(' VÉRIX CRITICAL VERIFICATION & SECURITY TEST SUITE');
  console.log('===============================================================');

  let passedTests = 0;
  let totalTests = 0;

  const assert = (condition, testName, details = '') => {
    totalTests++;
    if (condition) {
      passedTests++;
      console.log(` [PASS] ${testName}`);
      if (details) console.log(`        -> ${details}`);
    } else {
      console.error(`❌ [FAIL] ${testName}`);
      if (details) console.error(`        -> ${details}`);
      throw new Error(`Test failed: ${testName}`);
    }
  };

  try {
    // 1. Database Connection Check
    const [dbCheck] = await pool.query('SELECT 1 + 1 AS sum');
    assert(dbCheck[0].sum === 2, 'Test 1: MySQL Connection Verified');

    // 2. Fetch Scanner and Admin Users
    const [adminRows] = await pool.query("SELECT * FROM users WHERE role = 'ADMIN' LIMIT 1");
    const [scannerRows] = await pool.query("SELECT * FROM users WHERE role = 'SCANNER' ORDER BY id ASC");

    assert(adminRows.length > 0, 'Test 2a: Admin user exists in database', `Admin: ${adminRows[0].username}`);
    assert(scannerRows.length >= 2, 'Test 2b: At least 2 scanner accounts exist', `Scanners: ${scannerRows.map(s => s.username).join(', ')}`);

    const admin = adminRows[0];
    const scanner1 = scannerRows[0];
    const scanner2 = scannerRows[1];

    // 3. Create Dedicated Test Event
    const testEventName = `Security Test Event ${Date.now()}`;
    const [eventResult] = await pool.query(
      `INSERT INTO events (name, description, venue, event_date, status, created_by)
       VALUES (?, 'Automated security test suite', 'Security Lab Arena', NOW(), 'ACTIVE', ?)`,
      [testEventName, admin.id]
    );
    const testEventId = eventResult.insertId;
    assert(testEventId > 0, 'Test 3: Created dedicated test event', `Event ID: ${testEventId}`);

    // 4. Test Generating 1,000 Unique QR Codes
    console.log('\n--- Benchmarking Generation of 1,000 QR Codes ---');
    const startGen = Date.now();
    const batch = await generateBulkQRCodes(testEventId, 1000);
    const genDuration = Date.now() - startGen;

    assert(batch.quantity === 1000, 'Test 4a: Exactly 1,000 QR codes generated');
    assert(batch.startNumber === 'SILVER-0001' && batch.endNumber === 'SILVER-1000', 'Test 4b: Sequential numbering SILVER-0001 to SILVER-1000 verified');
    assert(batch.generatedTokens.length === 1000, 'Test 4c: 1,000 unique cryptographic tokens created');
    console.log(`        -> Generated 1,000 QR records in MySQL in ${genDuration}ms (${(1000 / (genDuration / 1000)).toFixed(0)} QRs/sec)`);

    // Verify uniqueness in MySQL
    const [uniqueCount] = await pool.query(
      'SELECT COUNT(DISTINCT token_hash) AS uniq_hashes, COUNT(DISTINCT qr_number) AS uniq_nums FROM qr_codes WHERE event_id = ?',
      [testEventId]
    );
    assert(uniqueCount[0].uniq_hashes === 1000, 'Test 4d: All 1,000 token hashes are strictly unique in DB');
    assert(uniqueCount[0].uniq_nums === 1000, 'Test 4e: All 1,000 QR numbers are strictly unique in DB');

    // 5. Test First-Time Scan (VERIFIED)
    console.log('\n--- Testing First-Time Verification ---');
    const targetTicket = batch.generatedTokens[10]; // e.g. QR-0011
    const verify1 = await verifyQRCode({
      rawScan: targetTicket.payload,
      scannerId: scanner1.id,
      ipAddress: '192.168.1.101',
      userAgent: 'VÉRIX Mobile Scanner v1'
    });

    assert(verify1.success === true, 'Test 5a: First scan succeeds (success: true)');
    assert(verify1.result === 'VERIFIED', 'Test 5b: Result is VERIFIED');
    assert(verify1.data.qrNumber === targetTicket.qrNumber, 'Test 5c: QR number matches target ticket');

    // Check DB status
    const [dbRow1] = await pool.query('SELECT status, verified_by, verified_at FROM qr_codes WHERE token_hash = ?', [targetTicket.tokenHash]);
    assert(dbRow1[0].status === 'VERIFIED', 'Test 5d: MySQL status updated to VERIFIED');
    assert(dbRow1[0].verified_by === scanner1.id, 'Test 5e: Scanner ID recorded in DB');

    // 6. Test Duplicate Scan (ALREADY_USED rejection)
    console.log('\n--- Testing Duplicate Scan Rejection ---');
    const verify2 = await verifyQRCode({
      rawScan: targetTicket.payload,
      scannerId: scanner2.id,
      ipAddress: '192.168.1.102',
      userAgent: 'VÉRIX Mobile Scanner v2'
    });

    assert(verify2.success === false, 'Test 6a: Duplicate scan rejected (success: false)');
    assert(verify2.result === 'ALREADY_USED', 'Test 6b: Result is ALREADY_USED');
    assert(verify2.data.firstVerifiedBy === scanner1.full_name, 'Test 6c: Returns previous verifier officer name');

    // Check duplicate log in verification_logs
    const [dupLogs] = await pool.query(
      "SELECT * FROM verification_logs WHERE scanned_token_hash = ? AND scan_result = 'ALREADY_USED'",
      [targetTicket.tokenHash]
    );
    assert(dupLogs.length >= 1, 'Test 6d: Duplicate attempt logged in audit trail');

    // 7. Test Invalid QR Scan
    console.log('\n--- Testing Invalid Token ---');
    const fakeToken = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
    const verifyInvalid = await verifyQRCode({
      rawScan: fakeToken,
      scannerId: scanner1.id,
      ipAddress: '192.168.1.101'
    });

    assert(verifyInvalid.success === false, 'Test 7a: Fake token rejected (success: false)');
    assert(verifyInvalid.result === 'INVALID', 'Test 7b: Result is INVALID');

    // 8. Test Revoked QR Scan
    console.log('\n--- Testing Revoked QR Code ---');
    const revokedTicket = batch.generatedTokens[20]; // e.g. QR-0021
    await pool.query("UPDATE qr_codes SET status = 'REVOKED' WHERE token_hash = ?", [revokedTicket.tokenHash]);

    const verifyRevoked = await verifyQRCode({
      rawScan: revokedTicket.payload,
      scannerId: scanner1.id
    });
    assert(verifyRevoked.success === false, 'Test 8a: Revoked ticket rejected (success: false)');
    assert(verifyRevoked.result === 'REVOKED', 'Test 8b: Result is REVOKED');

    // 9. CRITICAL CONCURRENCY TEST: Simultaneous Race Condition Test
    console.log('\n--- Testing Simultaneous High-Concurrency Scans (Double-Spend Prevention) ---');
    const raceTicket = batch.generatedTokens[50]; // an unused ticket
    const concurrencyCount = 10;
    console.log(` Firing ${concurrencyCount} simultaneous verification requests for the EXACT SAME QR code across multiple scanners...`);

    const promises = [];
    for (let i = 0; i < concurrencyCount; i++) {
      const activeScanner = i % 2 === 0 ? scanner1 : scanner2;
      promises.push(
        verifyQRCode({
          rawScan: raceTicket.payload,
          scannerId: activeScanner.id,
          ipAddress: `192.168.1.${100 + i}`,
          userAgent: `Concurrent Scanner ${i}`
        })
      );
    }

    const concurrentResults = await Promise.all(promises);

    const verifiedCount = concurrentResults.filter(r => r.result === 'VERIFIED').length;
    const alreadyUsedCount = concurrentResults.filter(r => r.result === 'ALREADY_USED').length;

    console.log(` Concurrent Results Breakdown:`);
    console.log(`   -> VERIFIED (Success):       ${verifiedCount}`);
    console.log(`   -> ALREADY_USED (Rejected):  ${alreadyUsedCount}`);

    assert(verifiedCount === 1, 'Test 9a: EXACTLY ONE simultaneous request succeeded in verifying the QR code');
    assert(alreadyUsedCount === (concurrencyCount - 1), `Test 9b: EXACTLY ${concurrencyCount - 1} simultaneous requests were rejected as ALREADY_USED`);

    // Verify DB integrity for the raced ticket
    const [raceDbRow] = await pool.query('SELECT status, verified_at, verified_by FROM qr_codes WHERE token_hash = ?', [raceTicket.tokenHash]);
    assert(raceDbRow[0].status === 'VERIFIED', 'Test 9c: Database status is VERIFIED');

    const [raceLogs] = await pool.query('SELECT scan_result, COUNT(*) as cnt FROM verification_logs WHERE scanned_token_hash = ? GROUP BY scan_result', [raceTicket.tokenHash]);
    const verifiedLogCount = raceLogs.find(l => l.scan_result === 'VERIFIED')?.cnt || 0;
    const dupLogCount = raceLogs.find(l => l.scan_result === 'ALREADY_USED')?.cnt || 0;

    assert(verifiedLogCount === 1, 'Test 9d: Exactly 1 VERIFIED log entry exists in audit database');
    assert(dupLogCount === (concurrencyCount - 1), 'Test 9e: Exactly 9 duplicate attempt logs recorded');

    // 10. Clean up test event
    await pool.query('DELETE FROM events WHERE id = ?', [testEventId]);
    console.log(` Test event ${testEventId} and associated records cleaned up.`);

    console.log('\n===============================================================');
    console.log(` TEST SUITE COMPLETE: ALL ${passedTests} / ${totalTests} TESTS PASSED PERFECTLY!`);
    console.log('===============================================================');

    process.exit(0);
  } catch (error) {
    console.error('\n Test Suite Failed:', error.message);
    process.exit(1);
  }
};

runTests();
