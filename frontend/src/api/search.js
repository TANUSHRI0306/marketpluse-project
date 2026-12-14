import apiClient from './client.js';

const searchApi = {
  async search(query, { signal } = {}) {
    const response = await apiClient.get('/search', { params: { q: query }, signal });
    return response.data;
  },
};

export default searchApi;
