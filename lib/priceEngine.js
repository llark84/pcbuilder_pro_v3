// lib/priceEngine.js
export const computeTotals = (items, { includeTax = false, taxRate = 0 } = {}) => {
  const clean = (n) => Number.isFinite(n) ? n : 0;
  const base = items.reduce((s, x) => s + clean(x.price?.base), 0);
  const shipping = items.reduce((s, x) => s + clean(x.price?.shipping), 0);
  const subtotal = base + shipping;
  const tax = includeTax ? subtotal * clean(taxRate) : 0;
  const total = subtotal + tax;
  return { base, shipping, tax, total };
};

// ---- Tier-aware vendor sorting ----
// Define vendor tiers. Tier-1 preferred.
// You can adjust or expand this list as needed.
const TIER1 = new Set(['Micro Center','B&H Photo','B&H','ASUS','MSI','Gigabyte','EVGA','Dell','Newegg','NVIDIA','Corsair','Samsung']);
const MARKETPLACES = new Set(['eBay','Amazon Renewed','Amazon Marketplace']);

export const vendorTier = (vendor) => {
  if (!vendor) return 99;
  if (MARKETPLACES.has(vendor)) return 3; // lowest priority
  return TIER1.has(vendor) ? 1 : 2;
};

// Within-tier price sort, but allow Tier-1 preference within a tolerance.
// Tolerance default 0.05 (5%) but can be overridden via env VAR PRICE_TIER_TOLERANCE (0.0 - 1.0).
export const priceWithinTolerance = (a, b, tol) => {
  const delta = Math.abs(a - b);
  const maxAB = Math.max(a, b);
  if (maxAB === 0) return true;
  return (delta / maxAB) <= tol;
};

export const bestOffer = (offers = []) => {
  if (!offers.length) return undefined;
  const tol = Math.min(Math.max(Number(process.env.PRICE_TIER_TOLERANCE ?? 0.05), 0), 1);
  // Sort by custom comparator
  const sorted = [...offers].sort((a, b) => {
    const va = String(a.price?.vendor ?? a.vendor ?? '').trim();
    const vb = String(b.price?.vendor ?? b.vendor ?? '').trim();
    const ta = vendorTier(va);
    const tb = vendorTier(vb);
    const pa = Number(a.price?.total ?? a.price ?? 0);
    const pb = Number(b.price?.total ?? b.price ?? 0);

    // If tiers differ and prices are within tolerance, prefer better tier
    if (ta !== tb && priceWithinTolerance(pa, pb, tol)) {
      return ta - tb; // lower tier number first
    }
    // Otherwise, normal ordering by price
    if (pa !== pb) return pa - pb;
    // Tie-breakers: shipping then vendor name
    const sa = Number(a.price?.shipping ?? 0);
    const sb = Number(b.price?.shipping ?? 0);
    if (sa !== sb) return sa - sb;
    return va.localeCompare(vb);
  });
  return sorted[0];
};
