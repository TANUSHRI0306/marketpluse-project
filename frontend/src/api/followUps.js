import apiClient from './client.js';

const followUpsApi = {
  async list(params = {}) {
    const response = await apiClient.get('/follow-ups', { params });
    return response.data;
  },
};

export default followUpsApi;
