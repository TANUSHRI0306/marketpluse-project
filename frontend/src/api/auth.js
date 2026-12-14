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
  async forgotPassword(email) {
    const response = await apiClient.post('/auth/forgot-password', { email });
    return response.data;
  },
  async resetPassword(details) {
    const response = await apiClient.post('/auth/reset-password', details);
    return response.data;
  },
};

export default authApi;
