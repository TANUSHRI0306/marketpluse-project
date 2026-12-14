import apiClient from './client.js';

export default function createResourceService(resource) {
  return {
    async list(params = {}) {
      const response = await apiClient.get(`/${resource}`, { params });
      return response.data;
    },
    async get(id) {
      const response = await apiClient.get(`/${resource}/${id}`);
      return response.data;
    },
    async create(record) {
      const response = await apiClient.post(`/${resource}`, record);
      return response.data;
    },
    async update(id, record) {
      const response = await apiClient.put(`/${resource}/${id}`, record);
      return response.data;
    },
    async remove(id) {
      const response = await apiClient.delete(`/${resource}/${id}`);
      return response.data;
    },
  };
}
