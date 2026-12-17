// Convex Deployment Endpoints for RFE Foam Pro

export const CONVEX_URL: string =
  (import.meta as any).env?.VITE_CONVEX_URL ||
  'https://flippant-dachshund-246.convex.cloud';

export const CONVEX_SITE_URL: string =
  (import.meta as any).env?.VITE_CONVEX_SITE_URL ||
  'https://flippant-dachshund-246.convex.site';
