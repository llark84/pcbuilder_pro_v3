// lib/schema.js
export const normalizePart = (p = {}) => ({
  id: String(p.id ?? p.sku ?? cryptoRandomId()),
  name: p.name ?? '',
  category: p.category ?? '',
  specs: p.specs ?? {},
  price: {
    base: Number(p.price?.base ?? p.price ?? 0),
    shipping: Number(p.price?.shipping ?? 0),
    total: Number((p.price?.base ?? p.price ?? 0) + (p.price?.shipping ?? 0)),
    currency: p.price?.currency ?? 'USD',
    vendor: p.price?.vendor ?? p.vendor ?? 'unknown',
  },
  availability: p.availability ?? 'in_stock',
  links: p.links ?? { product: p.url ?? '' },
});

export const normalizeAccessory = normalizePart;

export const normalizePreset = (preset = {}) => ({
  id: String(preset.id ?? cryptoRandomId()),
  name: preset.name ?? '',
  rationale: preset.rationale ?? '',
  parts: (preset.parts ?? []).map(normalizePart),
});

// Minimal random when no ID exists (avoid import cycles)
const cryptoRandomId = () => Math.random().toString(36).slice(2, 10);
