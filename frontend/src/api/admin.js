import apiClient from './client.js';

const adminApi = {
  async listUsers({ page = 1, limit = 20 } = {}) {
    const response = await apiClient.get('/admin/users', { params: { page, limit } });
    return response.data;
  },
  async changeUserRole(id, role) {
    const response = await apiClient.patch(`/admin/users/${id}/role`, { role });
    return response.data;
  },
  async listAuditLogs({ page = 1, limit = 20, action = '', entityType = '' } = {}) {
    const response = await apiClient.get('/admin/audit-logs', {
      params: { page, limit, ...(action ? { action } : {}), ...(entityType ? { entityType } : {}) },
    });
    return response.data;
  },
};

export default adminApi;
