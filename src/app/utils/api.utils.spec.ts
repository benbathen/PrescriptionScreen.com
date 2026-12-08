import { describe, it, expect } from 'vitest';
import { getApiUrl } from './api.utils';

describe('api.utils', () => {
  it('returns clean path when running in browser environment', () => {
    // In happy-dom environment, window.location exists
    expect(getApiUrl('/api/test')).toBe('/api/test');
    expect(getApiUrl('api/test')).toBe('api/test');
  });

  it('handles fallback in SSR environment', () => {
    const originalWindow = globalThis.window;
    try {
      delete (globalThis as Record<string, unknown>).window;
      (globalThis as Record<string, unknown>).process = { env: { PORT: '4000' } };
      expect(getApiUrl('/api/items')).toBe('http://127.0.0.1:4000/api/items');
      expect(getApiUrl('api/items')).toBe('http://127.0.0.1:4000/api/items');

      // Test default port when process.env.PORT is undefined
      (globalThis as Record<string, unknown>).process = { env: {} };
      expect(getApiUrl('/api/default')).toBe('http://127.0.0.1:3000/api/default');
    } finally {
      (globalThis as any).window = originalWindow;
    }
  });
});
