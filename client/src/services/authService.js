import api, { clearApiCache } from './api';
import { sessionStore } from './sessionStore';

export const authService = {
  async getGateStatus() {
    const response = await api.get('/auth/gate-status');
    return response.data;
  },

  async verifyGatePin(pin) {
    const response = await api.post('/auth/verify-gate', { pin });
    if (response.data?.success && response.data?.data?.gateToken) {
      localStorage.setItem('verix_gate_token', response.data.data.gateToken);
    }
    return response.data;
  },

  lockGate() {
    const user = this.getCurrentUser();
    if (user?.id && this.getToken()) {
      api.post('/auth/logout', {}).catch(() => {});
    }
    localStorage.removeItem('verix_gate_token');
    sessionStore.clearSession();
    sessionStorage.removeItem('verix_scanner_authorized');
    clearApiCache();
    window.dispatchEvent(new CustomEvent('verix-gate-locked'));
  },

  async login(loginIdentifier, password) {
    const response = await api.post('/auth/login', { loginIdentifier, password });
    if (response.data.success && response.data.data.token) {
      clearApiCache();
      sessionStore.setSession(response.data.data.token, response.data.data.user);
    }
    return response.data;
  },

  async getMe() {
    const response = await api.get('/auth/me');
    return response.data;
  },

  logout(redirectUrl = '/login') {
    const user = this.getCurrentUser();
    const token = this.getToken();
    if (user?.id && token) {
      // Send logout with THIS tab's token explicitly before clearing it
      api
        .post('/auth/logout', {}, { headers: { 'X-Verix-Auth-Token': token, Authorization: `Bearer ${token}` } })
        .catch(() => {});
    }
    sessionStore.clearSession();
    sessionStorage.removeItem('verix_scanner_authorized');
    clearApiCache();
    const safeUrl =
      typeof redirectUrl === 'string' && redirectUrl.startsWith('/') ? redirectUrl : '/login';
    setTimeout(() => {
      window.location.href = safeUrl;
    }, 50);
  },

  async heartbeat() {
    try {
      await api.post('/auth/heartbeat');
    } catch {}
  },

  getCurrentUser() {
    return sessionStore.getUser();
  },

  getToken() {
    return sessionStore.getToken();
  },

  getGateToken() {
    return localStorage.getItem('verix_gate_token');
  }
};
