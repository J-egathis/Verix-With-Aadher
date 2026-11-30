/**
 * MS VERIX Automated Aadhaar + Live Selfie + 2-Step Gate Verification E2E Test Suite
 * Tests against the live backend API (http://127.0.0.1:5000) and cleans up all test artifacts.
 */

import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import pool from '../config/database.js';
import {
  generateVerhoeffCheckDigit,
  validateAadhaarNumber,
  encryptAadhaar,
  decryptAadhaar
} from '../utils/aadhaarCrypto.js';
import { aadhaarStorageDir } from '../utils/aadhaarStorage.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = `http://127.0.0.1:${process.env.PORT || 5000}/api`;

// Minimal valid 1x1 PNG (base64) for clean photo upload testing
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const makeValidAadhaar = (prefix11) => `${prefix11}${generateVerhoeffCheckDigit(prefix11)}`;

const run = async () => {
  console.log('===================================================================');
  console.log(' MS VERIX AADHAAR + LIVE SELFIE + 2-STEP GATE VERIFICATION E2E TEST');
  console.log('===================================================================');

  let passed = 0;
  let total = 0;
  let testEventId = null;
  let savedSessions = [];

  const assert = (cond, name, detail = '') => {
    total++;
    if (cond) {
      passed++;
      console.log(` [PASS] ${name}`);
      if (detail) console.log(`        -> ${detail}`);
    } else {
      console.error(` [FAIL] ${name}`);
      if (detail) console.error(`        -> ${detail}`);
      throw new Error(`Assertion failed: ${name}`);
    }
  };

  let gateToken = '';
  let superToken = '';
  let scannerToken = '';

  const apiCall = async (endpoint, { method = 'GET', body, token, raw = false } = {}) => {
    const headers = {};
    if (gateToken) headers['X-Verix-Gate-Token'] = gateToken;
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['X-Verix-Auth-Token'] = token;
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    if (raw) return res;
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  };

  try {
    // Snapshot existing active_session_id so running this E2E test never kicks out an open browser tab
    const [existingSessions] = await pool.query(
      'SELECT id, active_session_id FROM users WHERE LOWER(username) IN (LOWER(?), LOWER(?))',
      [process.env.SUPER_ADMIN_USERNAME || 'MSVERIX', process.env.SCANNER_USERNAME || 'Scanner']
    );
    savedSessions = existingSessions;

    // 1. Unit-check Verhoeff & AES-256-GCM encryption
    const validAadhaar1 = makeValidAadhaar('23456789012');
    const validAadhaar2 = makeValidAadhaar('34567890123');
    const badAadhaar = `${validAadhaar1.slice(0, 11)}${(Number(validAadhaar1[11]) + 1) % 10}`;

    assert(validateAadhaarNumber(validAadhaar1).valid, 'Test 1a: Verhoeff accepts valid Aadhaar', validAadhaar1);
    assert(!validateAadhaarNumber(badAadhaar).valid, 'Test 1b: Verhoeff rejects wrong check digit', badAadhaar);
    assert(!validateAadhaarNumber('123456789012').valid, 'Test 1c: Rejects Aadhaar starting with 1');

    const enc = encryptAadhaar(validAadhaar1);
    assert(enc !== validAadhaar1 && decryptAadhaar(enc) === validAadhaar1, 'Test 1d: AES-256-GCM encrypt/decrypt round-trip');

    // 2. Unlock Security Gate + Login Super Admin & Scanner
    const gateRes = await apiCall('/auth/verify-gate', {
      method: 'POST',
      body: { pin: process.env.SECURITY_GATE_PIN }
    });
    assert(gateRes.status === 200 && gateRes.json?.data?.gateToken, 'Test 2a: Security Gate unlocked');
    gateToken = gateRes.json.data.gateToken;

    const superLogin = await apiCall('/auth/login', {
      method: 'POST',
      body: {
        loginIdentifier: process.env.SUPER_ADMIN_USERNAME || 'MSVERIX',
        password: process.env.SUPER_ADMIN_PASSWORD
      }
    });
    assert(superLogin.status === 200 && superLogin.json?.data?.token, 'Test 2b: Super Admin logged in');
    superToken = superLogin.json.data.token;

    const scanLogin = await apiCall('/auth/login', {
      method: 'POST',
      body: {
        loginIdentifier: process.env.SCANNER_USERNAME || 'Scanner',
        password: process.env.SCANNER_DEFAULT_PASSWORD
      }
    });
    assert(scanLogin.status === 200 && scanLogin.json?.data?.token, 'Test 2c: Scanner Officer logged in');
    scannerToken = scanLogin.json.data.token;

    // 3. Create isolated test event (Strict Aadhaar Mode = true) & generate 3 passes
    const createEv = await apiCall('/events', {
      method: 'POST',
      token: superToken,
      body: {
        name: `Aadhaar E2E Test ${Date.now()}`,
        venue: 'Verification Lab',
        event_date: '2026-12-20',
        require_aadhaar: true
      }
    });
    assert(createEv.status === 201 && createEv.json?.data?.id, 'Test 3a: Created strict-mode test event');
    testEventId = createEv.json.data.id;

    const genRes = await apiCall('/qr/generate', {
      method: 'POST',
      token: superToken,
      body: { eventId: testEventId, quantity: 3, passType: 'NORMAL' }
    });
    assert(genRes.status === 200 && genRes.json?.data?.quantityGenerated === 3, 'Test 3b: Generated 3 test Silver passes');

    // Fetch pass IDs & tokens
    const [qrRows] = await pool.query(
      'SELECT id, qr_number, token_hash FROM qr_codes WHERE event_id = ? ORDER BY id ASC',
      [testEventId]
    );
    const pass1 = qrRows[0];
    const pass2 = qrRows[1];
    const pass3 = qrRows[2];

    const payload1 = JSON.stringify({ sys: 'VERIX', eid: testEventId, num: pass1.qr_number, type: 'NORMAL', tok: pass1.token_hash });
    const payload2 = JSON.stringify({ sys: 'VERIX', eid: testEventId, num: pass2.qr_number, type: 'NORMAL', tok: pass2.token_hash });

    // 4. Reject invalid Aadhaar & missing selfie/aadhaar photo
    const badBind = await apiCall(`/qr/${pass1.id}/aadhaar`, {
      method: 'POST',
      token: superToken,
      body: {
        holderName: 'Test Devotee',
        aadhaarNumber: badAadhaar,
        aadhaarPhoto: TINY_PNG_DATA_URL,
        selfiePhoto: TINY_PNG_DATA_URL
      }
    });
    assert(badBind.status === 400, 'Test 4a: API rejects invalid Verhoeff Aadhaar checksum');

    const missingSelfie = await apiCall(`/qr/${pass1.id}/aadhaar`, {
      method: 'POST',
      token: superToken,
      body: {
        holderName: 'Test Devotee',
        aadhaarNumber: validAadhaar1,
        aadhaarPhoto: TINY_PNG_DATA_URL
      }
    });
    assert(missingSelfie.status === 400, 'Test 4b: API enforces BOTH Live Selfie & Aadhaar Card Photo');

    // 5. Bind valid Aadhaar + Live Selfie + Aadhaar Card Photo to pass1
    const okBind = await apiCall(`/qr/${pass1.id}/aadhaar`, {
      method: 'POST',
      token: superToken,
      body: {
        holderName: 'Abdul Rahman',
        aadhaarNumber: validAadhaar1,
        aadhaarPhoto: TINY_PNG_DATA_URL,
        selfiePhoto: TINY_PNG_DATA_URL
      }
    });
    assert(
      okBind.status === 200 &&
        okBind.json?.data?.aadhaar_linked === true &&
        okBind.json?.data?.aadhaar_masked === `XXXX XXXX ${validAadhaar1.slice(-4)}` &&
        okBind.json?.data?.has_selfie_photo === true &&
        okBind.json?.data?.has_aadhaar_photo === true,
      'Test 5: Bound Aadhaar + Live Selfie + Aadhaar Card Photo to Pass #1',
      okBind.json?.data?.aadhaar_masked
    );

    // 6. Duplicate Aadhaar in SAME event must be blocked (409)
    const dupBind = await apiCall(`/qr/${pass2.id}/aadhaar`, {
      method: 'POST',
      token: superToken,
      body: {
        holderName: 'Duplicate Attempt',
        aadhaarNumber: validAadhaar1,
        aadhaarPhoto: TINY_PNG_DATA_URL,
        selfiePhoto: TINY_PNG_DATA_URL
      }
    });
    assert(
      dupBind.status === 409 && String(dupBind.json?.message || '').includes(pass1.qr_number),
      'Test 6: Duplicate Aadhaar in same event blocked with 409',
      dupBind.json?.message
    );

    // 7. Scanner can fetch private Selfie & Aadhaar Card Photo; unauthenticated is denied
    const selfieFetch = await apiCall(`/qr/${pass1.id}/aadhaar-photo/selfie`, {
      token: scannerToken,
      raw: true
    });
    const aadhaarFetch = await apiCall(`/qr/${pass1.id}/aadhaar-photo/aadhaar`, {
      token: scannerToken,
      raw: true
    });
    const unauthFetch = await apiCall(`/qr/${pass1.id}/aadhaar-photo/aadhaar`, { raw: true });
    assert(selfieFetch.status === 200 && aadhaarFetch.status === 200, 'Test 7a: Authenticated Scanner fetches both private photos (200)');
    assert(unauthFetch.status === 401, 'Test 7b: Unauthenticated photo fetch blocked (401)');

    // 8. Strict Mode (require_aadhaar = 1): Unlinked pass2 is BLOCKED at /verify/inspect
    const strictBlock = await apiCall('/verify/inspect', {
      method: 'POST',
      token: scannerToken,
      body: { rawScan: payload2 }
    });
    assert(
      strictBlock.status === 400 && strictBlock.json?.result === 'AADHAAR_UNLINKED',
      'Test 8: Strict Mode blocks unlinked pass with AADHAAR_UNLINKED'
    );

    // 9. Flexible Warning Mode (require_aadhaar = 0): Unlinked pass2 shows PENDING_CONFIRMATION warning & allows confirm
    const toggleRes = await apiCall(`/events/${testEventId}`, {
      method: 'PUT',
      token: superToken,
      body: { require_aadhaar: false }
    });
    assert(toggleRes.status === 200 && Number(toggleRes.json?.data?.require_aadhaar) === 0, 'Test 9a: Switched event to Warning Override Mode');

    const warnInspect = await apiCall('/verify/inspect', {
      method: 'POST',
      token: scannerToken,
      body: { rawScan: payload2 }
    });
    assert(
      warnInspect.status === 200 &&
        warnInspect.json?.result === 'PENDING_CONFIRMATION' &&
        warnInspect.json?.data?.aadhaarLinked === false,
      'Test 9b: Unlinked pass enters PENDING_CONFIRMATION with warning in Flexible Mode'
    );

    const warnConfirm = await apiCall('/verify/confirm', {
      method: 'POST',
      token: scannerToken,
      body: { qrId: pass2.id }
    });
    assert(warnConfirm.status === 200 && warnConfirm.json?.result === 'VERIFIED', 'Test 9c: Officer confirmed unlinked pass via Warning Override');

    // 10. 2-Step Photo Check on linked pass1: Inspect -> Reject (ID_MISMATCH) keeps pass UNUSED!
    const inspect1 = await apiCall('/verify/inspect', {
      method: 'POST',
      token: scannerToken,
      body: { rawScan: payload1 }
    });
    assert(
      inspect1.status === 200 &&
        inspect1.json?.result === 'PENDING_CONFIRMATION' &&
        inspect1.json?.data?.aadhaarLinked === true &&
        inspect1.json?.data?.aadhaarMasked === `XXXX XXXX ${validAadhaar1.slice(-4)}` &&
        inspect1.json?.data?.aadhaarFull === `${validAadhaar1.slice(0, 4)} ${validAadhaar1.slice(4, 8)} ${validAadhaar1.slice(8, 12)}` &&
        inspect1.json?.data?.hasSelfiePhoto === true &&
        inspect1.json?.data?.hasAadhaarPhoto === true,
      'Test 10a: Inspect returns PENDING_CONFIRMATION with masked + full Aadhaar & both photos'
    );

    const reject1 = await apiCall('/verify/reject', {
      method: 'POST',
      token: scannerToken,
      body: { qrId: pass1.id, reason: 'Face did not match live selfie' }
    });
    assert(reject1.status === 200 && reject1.json?.result === 'ID_MISMATCH', 'Test 10b: Reject logs ID_MISMATCH');

    const [afterReject] = await pool.query('SELECT status FROM qr_codes WHERE id = ?', [pass1.id]);
    assert(afterReject[0].status === 'UNUSED', 'Test 10c: Rejected pass stays UNUSED so real holder is not locked out');

    // 11. Atomic Race-Condition Proof on 2-Step Confirm: 5 concurrent confirm clicks -> 1 VERIFIED, 4 ALREADY_USED
    const concurrentConfirms = await Promise.all(
      Array.from({ length: 5 }, () =>
        apiCall('/verify/confirm', {
          method: 'POST',
          token: scannerToken,
          body: { qrId: pass1.id }
        })
      )
    );
    const verCount = concurrentConfirms.filter((r) => r.json?.result === 'VERIFIED').length;
    const dupCount = concurrentConfirms.filter((r) => r.json?.result === 'ALREADY_USED').length;
    assert(verCount === 1 && dupCount === 4, 'Test 11: 5 concurrent confirms -> EXACTLY 1 VERIFIED and 4 ALREADY_USED');

    // 12. Re-scanning already-used pass1 returns ALREADY_USED WITH original holder's Aadhaar & Photos
    const dupInspect = await apiCall('/verify/inspect', {
      method: 'POST',
      token: scannerToken,
      body: { rawScan: payload1 }
    });
    assert(
      dupInspect.status === 400 &&
        dupInspect.json?.result === 'ALREADY_USED' &&
        dupInspect.json?.data?.aadhaarLinked === true &&
        dupInspect.json?.data?.hasSelfiePhoto === true &&
        dupInspect.json?.data?.hasAadhaarPhoto === true,
      'Test 12: Duplicate scan returns ALREADY_USED with original holder Aadhaar & both photos'
    );

    // 13. Bind & Unlink on pass3
    const bind3 = await apiCall(`/qr/${pass3.id}/aadhaar`, {
      method: 'POST',
      token: superToken,
      body: {
        holderName: 'Unlink Test',
        aadhaarNumber: validAadhaar2,
        aadhaarPhoto: TINY_PNG_DATA_URL,
        selfiePhoto: TINY_PNG_DATA_URL
      }
    });
    assert(bind3.status === 200, 'Test 13a: Linked pass3');
    const unlink3 = await apiCall(`/qr/${pass3.id}/aadhaar`, {
      method: 'DELETE',
      token: superToken
    });
    assert(unlink3.status === 200 && unlink3.json?.data?.aadhaar_linked === false, 'Test 13b: Unlinked pass3 cleanly');

    // 14. Clean up test event and confirm disk photos were deleted
    const [photoPathsBefore] = await pool.query(
      'SELECT aadhaar_photo_path, selfie_photo_path FROM qr_codes WHERE event_id = ? AND aadhaar_photo_path IS NOT NULL',
      [testEventId]
    );
    const delEv = await apiCall(`/events/${testEventId}`, {
      method: 'DELETE',
      token: superToken
    });
    assert(delEv.status === 200, 'Test 14a: Deleted isolated test event');
    testEventId = null;

    const remainingFiles = photoPathsBefore.filter(
      (p) =>
        (p.aadhaar_photo_path && fs.existsSync(path.join(aadhaarStorageDir, p.aadhaar_photo_path))) ||
        (p.selfie_photo_path && fs.existsSync(path.join(aadhaarStorageDir, p.selfie_photo_path)))
    );
    assert(remainingFiles.length === 0, 'Test 14b: Stored Aadhaar & Selfie photo files cleaned up on event delete');

    // Remove empty event folder if created
    console.log('\n===================================================================');
    console.log(` ALL ${passed} / ${total} AADHAAR + 2-STEP E2E TESTS PASSED!`);
    console.log('===================================================================');
  } catch (err) {
    console.error('\nAadhaar E2E test failed:', err.message);
    if (testEventId && superToken) {
      await apiCall(`/events/${testEventId}`, { method: 'DELETE', token: superToken }).catch(() => {});
    }
    for (const s of savedSessions) {
      await pool.query('UPDATE users SET active_session_id = ? WHERE id = ?', [s.active_session_id, s.id]).catch(() => {});
    }
    process.exit(1);
  }

  for (const s of savedSessions) {
    await pool.query('UPDATE users SET active_session_id = ? WHERE id = ?', [s.active_session_id, s.id]).catch(() => {});
  }
  process.exit(0);
};

run();
