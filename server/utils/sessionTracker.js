// Tracks currently logged-in / active scanner sessions in real time
const activeScannerSessions = new Map(); // userId -> lastSeenTimestamp (ms)

// A scanner is considered actively logged in if they logged in / sent heartbeat within the last 2 minutes
// and have not clicked Logout
const SESSION_TTL_MS = 2 * 60 * 1000;

export const markScannerOnline = (user) => {
  if (!user || !user.id) return;
  activeScannerSessions.set(Number(user.id), Date.now());
};

export const markScannerOffline = (userId) => {
  if (!userId) return;
  activeScannerSessions.delete(Number(userId));
};

export const isScannerOnline = (userId) => {
  const lastSeen = activeScannerSessions.get(Number(userId));
  if (!lastSeen) return false;
  if (Date.now() - lastSeen > SESSION_TTL_MS) {
    activeScannerSessions.delete(Number(userId));
    return false;
  }
  return true;
};

export const getOnlineScannerCount = () => {
  const now = Date.now();
  let count = 0;
  for (const [uid, lastSeen] of activeScannerSessions.entries()) {
    if (now - lastSeen <= SESSION_TTL_MS) {
      count++;
    } else {
      activeScannerSessions.delete(uid);
    }
  }
  return count;
};
