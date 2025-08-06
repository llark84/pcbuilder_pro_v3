// adapters/amazon_renewed.js
// Stub adapter for Amazon Renewed. Replace the inside of fetchParts with real API calls.
// Keep returned objects in the normalized part shape expected by lib/schema.js.
export async function fetchParts(query, opts = {}) {
  const enabled = process.env.USE_ADAPTERS === 'true';
  if (!enabled) {
    console.log('[adapter:Amazon Renewed] USE_ADAPTERS=false → returning empty list');
    return [
  // Marketplace caution injected by adapter
  // Items from this source are not verified by us. Proceed at your own risk.
];
  }
  console.log('[adapter:Amazon Renewed] (stub) would fetch parts for query:', query);
  // Example mock data to prove the pipeline works
  return [
  // Marketplace caution injected by adapter
  // Items from this source are not verified by us. Proceed at your own risk.
{
    id: 'amazon_renewed-demo-1',
    name: 'Amazon Renewed Demo Part 1',
    category: 'gpu',
    specs: { tdp: 250, length_mm: 300 },
    warning: 'Marketplace listing — not verified',
    price: { base: 299.99, shipping: 0, total: 299.99, currency: 'USD', vendor: 'Amazon Renewed' },
    availability: 'in_stock',
    links: { product: '' }
  }];
}
