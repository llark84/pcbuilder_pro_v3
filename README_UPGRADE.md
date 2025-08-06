

## Upgrade (Aug 2025)
This version adds:
- Guided Build Wizard (Beginner-friendly)
- Compatibility Score + Manual Override
- Beginner Mode toggle
- Price Aggregation hooks (`/api/priceQuote` stub)
- Integrity badge from `integrity_report.json`

### Run locally or in Replit
1) `npm install`
2) `npm start`
Open the webview → the app will load from `public/index.html` served by Express.


### Adapters & Caching (2025-08-05)
- **10‑minute cache** per retailer+parts combo to avoid rate limits.
- **Env toggles** (set to '0' to disable): ENABLE_ADAPTER_AMAZON, ENABLE_ADAPTER_NEWEGG, ENABLE_ADAPTER_MICROCENTER, ENABLE_ADAPTER_BH, ENABLE_ADAPTER_ASUS, ENABLE_ADAPTER_MSI, ENABLE_ADAPTER_GIGABYTE, ENABLE_ADAPTER_EVGA, ENABLE_ADAPTER_DELL, ENABLE_ADAPTER_EBAY, ENABLE_ADAPTER_AMAZON_RENEWED.
- Adapter stubs ready: `adapterAmazon`, `adapterNewegg`, `adapterMicroCenter`, `adapterBH`, `adapterASUS`, `adapterMSI`, `adapterGigabyte`, `adapterEVGA`, `adapterDell`, `adapterEbay`, `adapterAmazonRenewed`.
- Keep your API keys in environment variables; the app falls back to deterministic mock quotes if not configured.

- Added trust-grade compatibility engine and data validator. See `data/spec_schema.json` for expected fields.

### Live Pricing Adapters Setup (2025-08-05)
- Populate external ID fields in `data/parts.json` (see `data/spec_schema.json`): `asin`, `bh_sku`, `newegg_item`, `microcenter_sku`, `asus_sku`, `msi_sku`, `gigabyte_sku`, `evga_sku`, `dell_sku`, `ebay_query`, `amazon_renewed_query`.
- Set env secrets in Replit (or local): `AMAZON_PARTNER_TAG`, `AMAZON_ACCESS_KEY`, `AMAZON_SECRET_KEY`, plus any retailer tokens.
- Adapters use **timeout (5s)** and **retry (2x)**; all failures fall back gracefully so UI never breaks.
- Region detection stub returns 'US' by default; you can enable GeoIP later to localize retailers automatically.

### Live 'Best Build' Refresh (2025-08-05)
- New endpoints:
  - `POST /api/refreshParts` (admin-only via `x-admin-token` header or `?token=`) — pulls current totals from active adapters and computes live per-part **price** and **score** into `data/parts_cache.json`.
  - `GET /api/partsCache` — inspect live cache.
  - `GET /api/status` — quick health check with last refresh times.
- `suggestBuild()` now **prefers live cache** (price/score) when available, falling back to static `parts.json`.
- Set `ADMIN_TOKEN` in Replit Secrets; then schedule a daily refresh using a Replit cron or external ping service.
- The cache does *not* overwrite your curated `parts.json`; it augments it to keep suggestions current.
