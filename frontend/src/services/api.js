import axios from 'axios';

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:5000/api'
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
