import apiClient from './client.js';

const analyticsApi = {
  async get(params = {}) {
    const response = await apiClient.get('/analytics', { params });
    return response.data;
  },
};

export default analyticsApi;
