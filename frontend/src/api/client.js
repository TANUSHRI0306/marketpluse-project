import axios from 'axios';
import { getApiBaseUrl } from './config.js';

const baseURL = getApiBaseUrl(import.meta.env.VITE_API_BASE_URL, import.meta.env.PROD);

const apiClient = axios.create({
  baseURL,
  timeout: 12000,
  headers: { 'Content-Type': 'application/json' },
});

let accessToken = null;

export function setAccessToken(token) {
  accessToken = token;
}

apiClient.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

export default apiClient;
