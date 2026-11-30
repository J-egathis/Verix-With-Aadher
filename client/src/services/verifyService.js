import api from './api';

export const verifyService = {
  async inspectQR(scanPayload) {
    // Step 1: Inspect QR pass & return Aadhaar Photo + Live Selfie + Aadhaar Number before confirming
    const res = await api.post('/verify/inspect', scanPayload);
    return res.data;
  },

  async confirmQR(qrId) {
    // Step 2A: Officer confirmed face & Aadhaar match -> atomically grant entry
    const res = await api.post('/verify/confirm', { qrId });
    return res.data;
  },

  async rejectQR(qrId, reason = 'Face / Aadhaar photo mismatch at entrance') {
    // Step 2B: Officer rejected entry -> log ID_MISMATCH, pass stays UNUSED
    const res = await api.post('/verify/reject', { qrId, reason });
    return res.data;
  },

  async verifyQR(scanPayload) {
    // Legacy single-step verify
    const res = await api.post('/verify', scanPayload);
    return res.data;
  },

  async getLogs(params = {}) {
    const res = await api.get('/verify/logs', { params });
    return res.data;
  },

  async getMyScans(params = {}) {
    const res = await api.get('/verify/my-scans', { params });
    return res.data;
  }
};
