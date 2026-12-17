import axios from "axios";

const apiBase = (import.meta.env.VITE_API_URL || "")
  .replace(/\/+$/, "")
  .replace(/\/api\/v1$/, "");

const PUBLIC_PATHS = new Set([
  "/",
  "/about",
  "/login",
  "/register",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
]);

let memoryCsrfToken = null;

const getCookieValue = (name) => {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : null;
};

export const clearCsrfToken = () => {
  memoryCsrfToken = null;
};

const api = axios.create({
  baseURL: `${apiBase}/api/v1`,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const method = (config.method || "get").toUpperCase();
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const csrfToken = memoryCsrfToken || getCookieValue("csrfToken");
    if (csrfToken) {
      config.headers["X-CSRF-Token"] = csrfToken;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response.data?.csrfToken) {
      memoryCsrfToken = response.data.csrfToken;
    }
    return response;
  },
  (error) => {
    if (error.response?.status === 401) {
      memoryCsrfToken = null;
      const requestUrl = error.config?.url || "";
      const currentPath =
        typeof window !== "undefined" ? window.location.pathname : "";

      if (
        !requestUrl.includes("/auth/me") &&
        !PUBLIC_PATHS.has(currentPath) &&
        typeof window !== "undefined"
      ) {
        window.location.assign("/login");
      }
    }
    return Promise.reject(error);
  }
);

export default api;