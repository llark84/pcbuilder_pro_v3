// adapters/dell.js
// Stub adapter for Dell. Replace the inside of fetchParts with real API calls.
// Keep returned objects in the normalized part shape expected by lib/schema.js.
export async function fetchParts(query, opts = {}) {
  const enabled = process.env.USE_ADAPTERS === 'true';
  if (!enabled) {
    console.log('[adapter:Dell] USE_ADAPTERS=false → returning empty list');
    return [];
  }
  console.log('[adapter:Dell] (stub) would fetch parts for query:', query);
  // Example mock data to prove the pipeline works
  return [{
    id: 'dell-demo-1',
    name: 'Dell Demo Part 1',
    category: 'gpu',
    specs: { tdp: 250, length_mm: 300 },
    price: { base: 299.99, shipping: 0, total: 299.99, currency: 'USD', vendor: 'Dell' },
    availability: 'in_stock',
    links: { product: '' }
  }];
}
