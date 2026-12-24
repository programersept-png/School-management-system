import axios from 'axios';

const getDefaultApiUrl = () => {
  const hostname = typeof window !== 'undefined' && window.location.hostname
    ? window.location.hostname
    : 'localhost';
  const protocol = typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? 'https:'
    : 'http:';
  return `${protocol}//${hostname}:5001/api`;
};

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL || getDefaultApiUrl(),
  timeout: 15000
});

api.interceptors.request.use((config) => {
  const storedUser = localStorage.getItem('userInfo');
  if (storedUser) {
    try {
      const userInfo = JSON.parse(storedUser);
      if (userInfo.token) {
        config.headers.Authorization = `Bearer ${userInfo.token}`;
      }
    } catch {
      localStorage.removeItem('userInfo');
    }
  }
  return config;
});

api.interceptors.response.use((response) => response, (error) => {
  const requestUrl = error.config?.url || '';
  if (error.response?.status === 401 && !requestUrl.includes('/auth/login')) {
    localStorage.removeItem('userInfo');
    window.dispatchEvent(new Event('auth-session-expired'));
  }
  return Promise.reject(error);
});

export default api;
