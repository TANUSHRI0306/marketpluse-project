import apiClient from './client.js';

const dataTransferApi = {
  async preview(entity, csv) {
    const response = await apiClient.post(`/data-transfer/${entity}/preview`, csv, {
      headers: { 'Content-Type': 'text/csv' },
      transformRequest: [(value) => value],
    });
    return response.data;
  },
  async import(entity, csv, previewHash) {
    const response = await apiClient.post(`/data-transfer/${entity}/import`, csv, {
      headers: {
        'Content-Type': 'text/csv',
        'X-Import-Confirmed': 'true',
        'X-Preview-Hash': previewHash,
      },
      transformRequest: [(value) => value],
    });
    return response.data;
  },
  async export(entity, filters = {}) {
    const response = await apiClient.get(`/data-transfer/${entity}/export`, {
      params: Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '' && value != null)),
      responseType: 'blob',
    });
    return response;
  },
};

export default dataTransferApi;
