/**
 * Tab-Isolated Session Store
 * ---------------------------------------------------------------------------
 * Each browser tab keeps its OWN login token + user in sessionStorage, so
 * logging in as "Admin" in one tab can never silently replace the token used
 * by a "MSVERIX" (Super Admin) tab. localStorage only keeps the latest login
 * as a bootstrap copy, so a brand-new tab opens already signed in.
 */
const TOKEN_KEY = 'verix_token';
const USER_KEY = 'verix_user';
const TAB_LOGGED_OUT_KEY = 'verix_tab_logged_out';

const isValid = (v) => typeof v === 'string' && v && v !== 'undefined' && v !== 'null';

const safeGet = (storage, key) => {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

const safeSet = (storage, key, value) => {
  try {
    storage.setItem(key, value);
  } catch {}
};

const safeRemove = (storage, key) => {
  try {
    storage.removeItem(key);
  } catch {}
};

// Copy latest login from localStorage into THIS tab only once (new tab bootstrap)
const bootstrapTab = () => {
  if (isValid(safeGet(sessionStorage, TOKEN_KEY))) return;
  if (safeGet(sessionStorage, TAB_LOGGED_OUT_KEY) === 'true') return;
  const sharedToken = safeGet(localStorage, TOKEN_KEY);
  const sharedUser = safeGet(localStorage, USER_KEY);
  if (isValid(sharedToken) && isValid(sharedUser)) {
    safeSet(sessionStorage, TOKEN_KEY, sharedToken);
    safeSet(sessionStorage, USER_KEY, sharedUser);
  }
};

export const sessionStore = {
  getToken() {
    bootstrapTab();
    const token = safeGet(sessionStorage, TOKEN_KEY);
    return isValid(token) ? token : null;
  },

  getUser() {
    bootstrapTab();
    const raw = safeGet(sessionStorage, USER_KEY);
    if (!isValid(raw)) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  getUserRaw() {
    bootstrapTab();
    const raw = safeGet(sessionStorage, USER_KEY);
    return isValid(raw) ? raw : '';
  },

  setSession(token, user) {
    const userStr = typeof user === 'string' ? user : JSON.stringify(user);
    safeRemove(sessionStorage, TAB_LOGGED_OUT_KEY);
    safeSet(sessionStorage, TOKEN_KEY, token);
    safeSet(sessionStorage, USER_KEY, userStr);
    // Shared copy only bootstraps NEW tabs; existing tabs keep their own session
    safeSet(localStorage, TOKEN_KEY, token);
    safeSet(localStorage, USER_KEY, userStr);
  },

  updateUser(user) {
    const userStr = JSON.stringify(user);
    safeSet(sessionStorage, USER_KEY, userStr);
    // Keep shared bootstrap copy in sync only if it belongs to the same session token
    if (safeGet(localStorage, TOKEN_KEY) === safeGet(sessionStorage, TOKEN_KEY)) {
      safeSet(localStorage, USER_KEY, userStr);
    }
  },

  clearSession() {
    const myToken = safeGet(sessionStorage, TOKEN_KEY);
    safeRemove(sessionStorage, TOKEN_KEY);
    safeRemove(sessionStorage, USER_KEY);
    safeSet(sessionStorage, TAB_LOGGED_OUT_KEY, 'true');
    // Only clear the shared copy if it is THIS tab's session (never wipe another account's login)
    if (myToken && safeGet(localStorage, TOKEN_KEY) === myToken) {
      safeRemove(localStorage, TOKEN_KEY);
      safeRemove(localStorage, USER_KEY);
    }
  }
};
