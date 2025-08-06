// adapters/microcenter.js
// Real-call TEMPLATE for Micro Center-like API (replace URL/params with the real endpoint)
// Requires: process.env.MICROCENTER_API_KEY
// Node 18+ has global fetch; no extra deps.
import { normalizePart } from '../lib/schema.js';

export async function fetchParts(query, opts = {}) {
  const enabled = process.env.USE_ADAPTERS === 'true';
  if (!enabled) {
    console.log('[adapter:Micro Center] USE_ADAPTERS=false → returning empty list');
    return [];
  }
  const apiKey = process.env.MICROCENTER_API_KEY;
  if (!apiKey) {
    console.warn('[adapter:Micro Center] Missing MICROCENTER_API_KEY; returning empty list');
    return [];
  }

  // --- Replace this block with the actual Micro Center API details ---
  const endpoint = 'https://api.microcenter.example/v1/search'; // TODO: replace with real URL
  const params = new URLSearchParams({
    q: query,
    limit: String(opts.limit ?? 10),
    category: opts.category ?? '',
  });
  const url = `${endpoint}?${params.toString()}`;
  const headers = {
    'Authorization': `Bearer ${apiKey}`,
    'Accept': 'application/json',
  };
  // ---------------------------------------------------------------

  let resp;
  try {
    resp = await fetch(url, { headers });
  } catch (e) {
    console.error('[adapter:Micro Center] network error', e);
    return [];
  }
  if (!resp.ok) {
    console.error('[adapter:Micro Center] bad response', resp.status, await resp.text().catch(()=>''));
    return [];
  }
  let data;
  try {
    data = await resp.json();
  } catch (e) {
    console.error('[adapter:Micro Center] parse error', e);
    return [];
  }

  // Map API response to normalized part shape.
  // Adjust field names according to the real API response.
  const items = Array.isArray(data?.results) ? data.results : [];
  const mapped = items.map((r, i) => normalizePart({
    id: r.id ?? r.sku ?? `mc-${i}`,
    name: r.title ?? r.name ?? 'Unknown',
    category: (r.category || '').toLowerCase(),
    specs: {
      tdp: r.specs?.tdp,
      length_mm: r.specs?.length_mm,
      cooler_max_height_mm: r.specs?.cooler_max_height_mm,
      gpu_max_length_mm: r.specs?.gpu_max_length_mm,
      pcie_primary_lanes: r.specs?.pcie_primary_lanes,
    },
    price: {
      base: r.price ?? r.pricing?.base ?? 0,
      shipping: r.shipping ?? r.pricing?.shipping ?? 0,
      currency: r.currency ?? 'USD',
      vendor: 'Micro Center'
    },
    availability: r.availability ?? 'unknown',
    links: { product: r.url ?? '' }
  })).map(p => ({ ...p, price: { ...p.price, total: (p.price.base || 0) + (p.price.shipping || 0) } }));

  return mapped;
}
