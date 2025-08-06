// adapters/index.js
import { fetchParts as amazon } from './amazon.js';
import { fetchParts as newegg } from './newegg.js';
import { fetchParts as microcenter } from './microcenter.js';
import { fetchParts as bhphoto } from './bhphoto.js';
import { fetchParts as asus } from './asus.js';
import { fetchParts as msi } from './msi.js';
import { fetchParts as gigabyte } from './gigabyte.js';
import { fetchParts as evga } from './evga.js';
import { fetchParts as dell } from './dell.js';
import { fetchParts as ebay } from './ebay.js';
import { fetchParts as amazon_renewed } from './amazon_renewed.js';

const adapters = {
  amazon, newegg, microcenter, bhphoto, asus, msi, gigabyte, evga, dell, ebay, amazon_renewed
};

/**
 * Filter vendors: disable marketplaces unless explicitly enabled.
 */
function filterVendors(vendors) {
  const marketplaces = new Set(['ebay', 'amazon_renewed']);
  const enableMarketplaces = process.env.ENABLE_MARKETPLACES === 'true';
  const chosen = vendors && vendors.length ? vendors : Object.keys(adapters);
  return chosen.filter(v => enableMarketplaces || (v && !marketplaces.has(v)));
}

/**
 * Fetch from a subset of vendors. If none provided, use all (minus marketplaces by default).
 * Returns a flat list of normalized parts.
 */
export async function fetchFromVendors(query, vendors = []){
  const keys = filterVendors(vendors);
  const results = await Promise.all(keys.map(k => adapters[k]?.(query).catch(e => (console.error('adapter error', k, e), []))));
  return results.flat();
}


function isAvailable(item){
  const a = String(item?.availability || '').toLowerCase();
  if (!a) return true;
  return ['in_stock','available','instock'].includes(a);
}
