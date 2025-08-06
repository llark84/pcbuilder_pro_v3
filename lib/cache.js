// lib/cache.js
const store = new Map();

export const getCache = (k) => {
  const v = store.get(k);
  if (!v) return null;
  if (Date.now() > v.expires) { store.delete(k); return null; }
  return v.data;
};

export const setCache = (k, data, ttlMs = 10 * 60 * 1000) => {
  store.set(k, { data, expires: Date.now() + ttlMs });
};
