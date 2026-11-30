import api from './api';

export const dashboardService = {
  async getStats(eventId = null) {
    const params = eventId ? { eventId } : {};
    const res = await api.get('/dashboard/stats', { params });
    return res.data;
  }
};
