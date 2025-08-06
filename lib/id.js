// lib/id.js
export const newShareId = () => {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `b-${ts}-${rand}`;
};
