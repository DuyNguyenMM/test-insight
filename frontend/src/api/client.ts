import axios from "axios";

const apiClient = axios.create({
  baseURL: "/api",
  headers: { "Content-Type": "application/json" },
});

// Inject JWT on every request
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem("access_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Let the runtime set multipart boundary for FormData (do not use application/json)
  if (config.data instanceof FormData) {
    config.headers.delete("Content-Type");
  }
  return config;
});

// Redirect to login on 401 (but not during sign-in — that would reload the page and clear the form)
apiClient.interceptors.response.use(
  (res) => res,
  (error) => {
    const skip =
      error.config?.skipAuthRedirect === true ||
      (typeof error.config?.url === "string" && error.config.url.includes("/auth/login"));
    if (error.response?.status === 401 && !skip) {
      localStorage.removeItem("access_token");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export default apiClient;
