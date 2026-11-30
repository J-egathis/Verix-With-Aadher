import api from './api';

const extractFilename = (headers, fallbackName) => {
  const disposition = headers?.['content-disposition'] || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  return match && match[1] ? match[1] : fallbackName;
};

const triggerBlobDownload = async (endpoint, fallbackFilename) => {
  let res;
  try {
    // Large exports (1000s of passes) can take time on shared hosting -> allow up to 10 minutes
    res = await api.get(endpoint, { responseType: 'blob', timeout: 10 * 60 * 1000 });
  } catch (err) {
    // Blob error bodies hide the server message -> decode it so the user sees the real reason
    const data = err.response?.data;
    if (data instanceof Blob) {
      try {
        const parsed = JSON.parse(await data.text());
        err.response.data = parsed;
      } catch {}
    } else if (err.code === 'ECONNABORTED') {
      err.response = { data: { message: 'Download is taking too long. Please try again in a moment.' } };
    }
    throw err;
  }
  const filename = extractFilename(res.headers, fallbackFilename);
  const blobUrl = window.URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => window.URL.revokeObjectURL(blobUrl), 60000);
};

export const qrService = {
  async generateQRCodes(eventId, quantity, passType = 'NORMAL') {
    const res = await api.post('/qr/generate', { eventId, quantity, passType });
    return res.data;
  },

  async getQRCodesByEvent(eventId, params = {}) {
    const res = await api.get(`/qr/event/${eventId}`, { params });
    return res.data;
  },

  async revokeQRCode(id) {
    const res = await api.post(`/qr/${id}/revoke`);
    return res.data;
  },

  async restoreQRCode(id) {
    const res = await api.post(`/qr/${id}/restore`);
    return res.data;
  },

  async resetQRCode(id) {
    const res = await api.post(`/qr/${id}/reset`);
    return res.data;
  },

  async deleteQRCodesByPassType(eventId, passType) {
    const res = await api.delete(`/qr/event/${eventId}/pass-type/${passType}`);
    return res.data;
  },

  async deleteSingleQRCode(id) {
    const res = await api.delete(`/qr/${id}`);
    return res.data;
  },

  async downloadPdf(eventId, batchId = '', passType = '') {
    const qs = new URLSearchParams();
    if (batchId) qs.set('batch', batchId);
    if (passType) qs.set('passType', passType);
    const queryStr = qs.toString();
    const endpoint = `/qr/download/${eventId}/pdf${queryStr ? `?${queryStr}` : ''}`;
    await triggerBlobDownload(endpoint, `ms_verix_event_${eventId}_tickets.pdf`);
  },

  async downloadZip(eventId, batchId = '', passType = '') {
    const qs = new URLSearchParams();
    if (batchId) qs.set('batch', batchId);
    if (passType) qs.set('passType', passType);
    const queryStr = qs.toString();
    const endpoint = `/qr/download/${eventId}/zip${queryStr ? `?${queryStr}` : ''}`;
    await triggerBlobDownload(endpoint, `ms_verix_event_${eventId}_qrcodes.zip`);
  },

  async downloadReportPdf(eventId) {
    await triggerBlobDownload(
      `/qr/download/${eventId}/report-pdf`,
      `MS_VERIX_Audit_Report_Event_${eventId}.pdf`
    );
  },

  async downloadSinglePng(id, qrNumber = 'QR') {
    await triggerBlobDownload(`/qr/single/${id}/png`, `${qrNumber}.png`);
  },

  async fetchSinglePngObjectUrl(id) {
    const res = await api.get(`/qr/single/${id}/png`, { responseType: 'blob' });
    return window.URL.createObjectURL(res.data);
  },

  async lookupPassForAadhaar(payload) {
    // payload: { rawScan } OR { eventId, qrNumber }
    const res = await api.post('/qr/aadhaar/lookup', payload);
    return res.data;
  },

  async bindAadhaar(qrId, payload) {
    // payload: { holderName, aadhaarNumber, aadhaarPhoto, selfiePhoto }
    const res = await api.post(`/qr/${qrId}/aadhaar`, payload, { timeout: 120000 });
    return res.data;
  },

  async unlinkAadhaar(qrId) {
    const res = await api.delete(`/qr/${qrId}/aadhaar`);
    return res.data;
  },

  async fetchAadhaarPhotoObjectUrl(qrId, kind = 'aadhaar') {
    const res = await api.get(`/qr/${qrId}/aadhaar-photo/${kind}`, { responseType: 'blob' });
    return window.URL.createObjectURL(res.data);
  }
};
