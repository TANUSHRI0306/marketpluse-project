import apiClient from './client.js';

const notificationsApi = {
  async list({ page = 1, limit = 20 } = {}) {
    const response = await apiClient.get('/notifications', { params: { page, limit } });
    return response.data;
  },
  async unreadCount() {
    const response = await apiClient.get('/notifications/unread-count');
    return response.data;
  },
  async markRead(id) {
    const response = await apiClient.patch(`/notifications/${id}/read`);
    return response.data;
  },
  async markAllRead() {
    const response = await apiClient.patch('/notifications/read-all');
    return response.data;
  },
  async remove(id) {
    const response = await apiClient.delete(`/notifications/${id}`);
    return response.data;
  },
};

export default notificationsApi;
