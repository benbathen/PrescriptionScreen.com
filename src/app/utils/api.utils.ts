/**
 * Utility to resolve internal API URLs safely in both browser and server (SSR) environments.
 * Prevents "TypeError: Failed to parse URL / Invalid URL" during SSR execution.
 */
export function getApiUrl(path: string): string {
  if (typeof window !== 'undefined' && window.location) {
    return path;
  }
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process;
  const port = proc?.env?.['PORT'] || '3000';
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `http://127.0.0.1:${port}${cleanPath}`;
}
