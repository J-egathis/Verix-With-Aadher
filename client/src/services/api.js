import axios from 'axios';
import { sessionStore } from './sessionStore';

const memoryCache = new Map();

export const buildCacheKey = (url, params) => {
  if (!url) return '';
  if (!params || typeof params !== 'object') return url;
  const entries = Object.entries(params)
    .filter(([, val]) => val !== undefined && val !== null && val !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return url;
  const qs = entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${url}?${qs}`;
};

export const getCachedData = (key) => {
  if (!key) return null;
  if (memoryCache.has(key)) return memoryCache.get(key);
  try {
    const raw = sessionStorage.getItem(`ms_verix_cache_${key}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      memoryCache.set(key, parsed);
      return parsed;
    }
  } catch {}
  return null;
};

export const setCachedData = (key, data) => {
  if (!key || !data) return;
  memoryCache.set(key, data);
  try {
    sessionStorage.setItem(`ms_verix_cache_${key}`, JSON.stringify(data));
  } catch {}
};

export const getCachedQuery = (url, params) => {
  return getCachedData(buildCacheKey(url, params));
};

export const setCachedQuery = (url, params, data) => {
  setCachedData(buildCacheKey(url, params), data);
};

export const clearApiCache = () => {
  memoryCache.clear();
  try {
    Object.keys(sessionStorage).forEach((k) => {
      if (k.startsWith('ms_verix_cache_')) {
        sessionStorage.removeItem(k);
      }
    });
  } catch {}
};

const api = axios.create({
  baseURL: '/api',
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Request interceptor: attach BOTH standard Authorization AND proxy-safe X-Verix-Auth-Token + X-Verix-Gate-Token
// Token is read from THIS TAB's isolated session (never from another tab's login)
api.interceptors.request.use(
  (config) => {
    const token = sessionStore.getToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
      config.headers['X-Verix-Auth-Token'] = token;
    }
    const gateToken = localStorage.getItem('verix_gate_token');
    if (gateToken && gateToken !== 'undefined' && gateToken !== 'null') {
      config.headers['X-Verix-Gate-Token'] = gateToken;
    }

    // Cache-bust every GET (incl. PDF/ZIP downloads) so no proxy/CDN can ever return a stale response
    if ((config.method || 'get').toLowerCase() === 'get') {
      config.verixCacheUrl = config.url;
      config.verixCacheParams = config.params;
      config.params = { ...(config.params || {}), _ts: Date.now() };
      config.headers['Cache-Control'] = 'no-cache';
      config.headers.Pragma = 'no-cache';
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: enforce Security Gate lock & Single-Device session kick-out
api.interceptors.response.use(
  (response) => {
    if (
      response.config.responseType !== 'blob' &&
      (response.config.method || 'get').toLowerCase() === 'get' &&
      response.data?.success
    ) {
      const cacheUrl = response.config.verixCacheUrl || response.config.url;
      const cacheParams = response.config.verixCacheParams;
      setCachedData(cacheUrl, response.data.data);
      if (cacheParams) {
        setCachedQuery(cacheUrl, cacheParams, response.data.data);
      }
    }
    return response;
  },
  (error) => {
    const status = error.response?.status;
    const errCode = error.response?.data?.code;

    // Stage 2 (Option A): Security Gate token missing or invalid -> immediately re-lock Gate
    if (status === 403 && errCode === 'GATE_LOCKED') {
      localStorage.removeItem('verix_gate_token');
      window.dispatchEvent(new CustomEvent('verix-gate-locked'));
      return Promise.reject(error);
    }

    // Role mismatch safety net: re-sync this tab's user role from server so UI never shows wrong buttons
    if (status === 403 && /^Access denied\. Role/i.test(error.response?.data?.message || '')) {
      window.dispatchEvent(new CustomEvent('verix-role-sync'));
    }

    // Stage 1 & 2 (Option B): Session ended on another device or kicked by Admin
    if (status === 401) {
      const url = error.config?.url || '';
      const isLoginOrGate = url.includes('/auth/login') || url.includes('/auth/verify-gate');
      const currentPath = window.location.pathname;
      const hadToken = Boolean(sessionStore.getToken());

      if (!isLoginOrGate && currentPath !== '/login') {
        const serverMsg = error.response?.data?.message || '';
        if (hadToken && serverMsg.startsWith('Session ended:')) {
          try {
            sessionStorage.setItem('verix_session_notice', serverMsg);
          } catch {}
        }
        sessionStore.clearSession();
        clearApiCache();
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
