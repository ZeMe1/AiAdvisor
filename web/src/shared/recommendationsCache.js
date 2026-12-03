// Shared client-side stale-while-revalidate cache for RecommendationsPage.
// Kept in a standalone module so lazy-loaded pages and admin tabs can invalidate it
// without creating static cross-chunk imports.

let globalRecCache = null;
let globalRecCacheUser = null;

export function getRecommendationsCache(username) {
  if (!username || globalRecCacheUser !== username) return null;
  return globalRecCache;
}

export function setRecommendationsCache(username, data) {
  globalRecCache = data;
  globalRecCacheUser = username || null;
}

export function clearRecommendationsCache() {
  globalRecCache = null;
  globalRecCacheUser = null;
}
