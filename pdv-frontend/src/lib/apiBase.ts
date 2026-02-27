const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '');

export const resolveApiBaseUrl = (): string => {
  const fromEnv = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (fromEnv) return trimTrailingSlash(fromEnv);

  if (typeof window !== 'undefined' && window.location?.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:3000`;
  }

  return 'http://localhost:3000';
};

export const API_BASE_URL = resolveApiBaseUrl();

export const apiUrl = (path: string): string => {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
};

export const rewriteLocalhostApiUrl = (inputUrl: string): string => {
  if (!inputUrl) return inputUrl;
  return inputUrl.replace(/^https?:\/\/localhost:3000/i, API_BASE_URL);
};

