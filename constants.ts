// Convex Deployment Endpoints for RFE Foam Pro

function normalizeUrl(raw: string | undefined, fallback: string): string {
  const value = (raw || fallback).trim().replace(/\/+$/, '');
  return value || fallback;
}

export const CONVEX_URL: string = normalizeUrl(
  (import.meta as any).env?.VITE_CONVEX_URL,
  'https://flippant-dachshund-246.convex.cloud'
);

export const CONVEX_SITE_URL: string = normalizeUrl(
  (import.meta as any).env?.VITE_CONVEX_SITE_URL,
  'https://flippant-dachshund-246.convex.site'
);
