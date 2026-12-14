import apiClient from './client.js';
import createResourceService from './createResourceService.js';

const leadsApi = createResourceService('leads');
leadsApi.assign = async (id, assignedTo) => {
  const response = await apiClient.patch(`/leads/${id}/assignment`, { assignedTo });
  return response.data;
};
leadsApi.setPriority = async (id, priority) => {
  const response = await apiClient.patch(`/leads/${id}/priority`, { priority });
  return response.data;
};
export default leadsApi;
