import apiClient from './client.js';

const leadActivitiesApi = {
  async list(leadId, params = {}) {
    const response = await apiClient.get(`/leads/${leadId}/activities`, { params });
    return response.data;
  },
  async create(leadId, activity) {
    const response = await apiClient.post(`/leads/${leadId}/activities`, activity);
    return response.data;
  },
  async update(leadId, activityId, updates) {
    const response = await apiClient.put(`/leads/${leadId}/activities/${activityId}`, updates);
    return response.data;
  },
  async setCompletion(leadId, activityId, isCompleted) {
    const response = await apiClient.patch(`/leads/${leadId}/activities/${activityId}/completion`, { isCompleted });
    return response.data;
  },
  async remove(leadId, activityId) {
    const response = await apiClient.delete(`/leads/${leadId}/activities/${activityId}`);
    return response.data;
  },
};

export default leadActivitiesApi;
