// adapters/amazon.js
// Stub adapter for Amazon. Replace the inside of fetchParts with real API calls.
// Keep returned objects in the normalized part shape expected by lib/schema.js.
export async function fetchParts(query, opts = {}) {
  const enabled = process.env.USE_ADAPTERS === 'true';
  if (!enabled) {
    console.log('[adapter:Amazon] USE_ADAPTERS=false → returning empty list');
    return [];
  }
  console.log('[adapter:Amazon] (stub) would fetch parts for query:', query);
  // Example mock data to prove the pipeline works
  return [{
    id: 'amazon-demo-1',
    name: 'Amazon Demo Part 1',
    category: 'gpu',
    specs: { tdp: 250, length_mm: 300 },
    price: { base: 299.99, shipping: 0, total: 299.99, currency: 'USD', vendor: 'Amazon' },
    availability: 'in_stock',
    links: { product: '' }
  }];
}
