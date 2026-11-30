import React, { createContext, useContext, useState, useEffect } from 'react';
import { authService } from '../services/authService';
import { sessionStore } from '../services/sessionStore';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  // Check for seamless HTTPS handoff token in URL query params
  const checkUrlTokenHandoff = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get('verix_token');
      const urlUser = params.get('verix_user');
      if (urlToken && urlUser) {
        sessionStore.setSession(urlToken, urlUser);
        // Clean query parameters from address bar
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch (e) {
      console.warn('Token handoff check error:', e);
    }
  };

  checkUrlTokenHandoff();

  const [user, setUser] = useState(() => authService.getCurrentUser());
  const [token, setToken] = useState(() => authService.getToken());
  const [loading, setLoading] = useState(() => !(authService.getToken() && authService.getCurrentUser()));

  // Always re-validate THIS tab's role with the server (single source of truth)
  const syncUserFromServer = async () => {
    const storedToken = authService.getToken();
    if (!storedToken) return;
    try {
      const res = await authService.getMe();
      if (res.success && res.data.user) {
        setUser(res.data.user);
        setToken(storedToken);
        sessionStore.updateUser(res.data.user);
      }
    } catch (error) {
      console.error('Session validation failed:', error);
    }
  };

  useEffect(() => {
    const initAuth = async () => {
      const storedToken = authService.getToken();
      if (storedToken) {
        try {
          const res = await authService.getMe();
          if (res.success && res.data.user) {
            setUser(res.data.user);
            setToken(storedToken);
            sessionStore.updateUser(res.data.user);
          }
        } catch (error) {
          console.error('Session validation failed:', error);
          setUser(null);
          setToken(null);
        }
      }
      setLoading(false);
    };

    initAuth();

    // Server says role mismatch -> refresh role so UI buttons match real permissions
    const onRoleSync = () => {
      syncUserFromServer();
    };
    window.addEventListener('verix-role-sync', onRoleSync);
    return () => window.removeEventListener('verix-role-sync', onRoleSync);
  }, []);

  // Keep scanner session marked as Active while Scanner is logged in, and mark Offline on tab close
  useEffect(() => {
    if (!user || user.role !== 'SCANNER') return;

    authService.heartbeat();
    const hbInterval = setInterval(() => {
      authService.heartbeat();
    }, 5000);

    const handleUnload = () => {
      try {
        const activeToken = authService.getToken();
        if (!activeToken) return;
        const gateToken = authService.getGateToken();
        const headers = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
          'X-Verix-Auth-Token': activeToken
        };
        if (gateToken) {
          headers['X-Verix-Gate-Token'] = gateToken;
        }
        fetch('/api/auth/logout', {
          method: 'POST',
          keepalive: true,
          headers,
          body: JSON.stringify({})
        });
      } catch {}
    };

    window.addEventListener('beforeunload', handleUnload);
    return () => {
      clearInterval(hbInterval);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [user]);

  const login = async (identifier, password) => {
    const res = await authService.login(identifier, password);
    if (res.success) {
      setUser(res.data.user);
      setToken(res.data.token);
    }
    return res;
  };

  const logout = (redirectUrl = '/login') => {
    setUser(null);
    setToken(null);
    const safeUrl =
      typeof redirectUrl === 'string' && redirectUrl.startsWith('/') ? redirectUrl : '/login';
    authService.logout(safeUrl);
  };

  const value = {
    user,
    token,
    loading,
    isAuthenticated: !!token && !!user,
    isAdmin: user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN',
    isSuperAdmin: user?.role === 'SUPER_ADMIN',
    isScanner: user?.role === 'SCANNER',
    login,
    logout
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
