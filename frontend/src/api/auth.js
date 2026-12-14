import apiClient from './client.js';

const authApi = {
  async register(details) {
    const response = await apiClient.post('/auth/register', details);
    return response.data;
  },
  async login(credentials) {
    const response = await apiClient.post('/auth/login', credentials);
    return response.data;
  },
};

export default authApi;
