const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '');

export const resolveApiBaseUrl = (): string => {
  const fromEnv = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (fromEnv) {
    // Evita mixed-content: pagina HTTPS chamando API HTTP.
    // Nessa situacao usamos path relativo e deixamos o Vite proxyar para o backend.
    if (typeof window !== 'undefined' && window.location?.protocol === 'https:' && /^http:\/\//i.test(fromEnv)) {
      return '';
    }
    return trimTrailingSlash(fromEnv);
  }

  if (typeof window !== 'undefined') {
    // Default same-origin in browser to work behind reverse-proxy/CDN.
    return '';
  }

  return 'http://localhost:3000';
};

export const API_BASE_URL = resolveApiBaseUrl();
