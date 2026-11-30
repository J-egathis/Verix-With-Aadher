import api from './api';

export const userService = {
  async getScanners() {
    const res = await api.get('/users/scanners');
    return res.data;
  },

  async createScanner(scannerData) {
    const res = await api.post('/users/scanners', scannerData);
    return res.data;
  },

  async toggleScannerStatus(scannerId, isActive) {
    const res = await api.patch(`/users/scanners/${scannerId}/status`, { isActive });
    return res.data;
  },

  async resetScannerPassword(scannerId, newPassword) {
    const res = await api.post(`/users/scanners/${scannerId}/reset-password`, { newPassword });
    return res.data;
  },

  async kickScanner(scannerId) {
    const res = await api.post(`/users/scanners/${scannerId}/kick`);
    return res.data;
  },

  async deleteScanner(scannerId) {
    const res = await api.delete(`/users/scanners/${scannerId}`);
    return res.data;
  }
};
