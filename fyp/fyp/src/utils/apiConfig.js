/**
 * Global API Configuration
 * All API calls should use this configuration for consistent base URL
 */

// Detect if we're running on dev server or production
// Dev server: http://localhost:5173 -> use http://localhost/FYPs/backend/api
// Production: use the same origin as the frontend
const isDevServer = window.location.port === '5173';
const API_BASE_URL = isDevServer 
  ? 'http://localhost/FYPs/backend/api'
  : `${window.location.origin}/FYPs/backend/api`;

// Export as both default (string for direct use) and named export (object for flexibility)
export default API_BASE_URL;

// Also export as object for consistency with other apps
export const apiConfig = {
  baseURL: API_BASE_URL,
  timeout: 10000
};
