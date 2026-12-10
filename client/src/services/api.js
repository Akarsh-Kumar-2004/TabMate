import axios from 'axios';

const client = axios.create({ baseURL: '/api', timeout: 90_000 });
const TOKEN = 'tabmate.token';

export const getToken = () => localStorage.getItem(TOKEN);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN, t) : localStorage.removeItem(TOKEN));

let onSessionExpired = () => {};
export const setSessionExpiredHandler = (fn) => (onSessionExpired = fn);

client.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  (res) => (res.config.responseType === 'blob' ? res.data : res.data.data),
  (err) => {
    if (err.response?.status === 401 && getToken()) onSessionExpired();
    const message = err.response?.data?.error?.message || (err.response ? 'Something went wrong. Please try again.' : 'Cannot reach the server. Check that it is running.');
    return Promise.reject(Object.assign(new Error(message), { status: err.response?.status }));
  }
);

export default client;
