// lib/logger.js
export const log = (...a) => console.log(new Date().toISOString(), ...a);
