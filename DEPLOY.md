# Deploy to Render (GitHub required)

## 1) Push to GitHub
```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/pcbuilder_pro_v3.git
git push -u origin main
```

## 2) Create Web Service on Render
- Connect your GitHub and pick this repo.
- Build Command: `npm install`
- Start Command: `npm start`
- Instance: Free
- Environment:
  - `NODE_ENV=production`
  - `USE_ADAPTERS=false` (set to `true` when ready to hit adapters)
  - `ENABLE_MARKETPLACES=false` (recommended; enables eBay/Amazon Renewed only if set `true`)
  - Add API keys as needed (`MICROCENTER_API_KEY`, etc.).

## 3) Endpoints
- `GET /api/parts`
- `GET /api/presets`
- `POST /api/price`
- `POST /api/compatibility`
- `POST /api/parts/search` with `{ "query": "RTX 4080", "vendors": ["microcenter"] }`

## Notes
- Marketplace sources return items with a `warning` field (e.g., "Marketplace listing — not verified").
- Adapters live in `/adapters/`; replace stub bodies with real API logic when ready.


## Tier-aware sorting
- Controlled by `PRICE_TIER_TOLERANCE` (default 0.05 = 5%).
- Tier-1 vendors are preferred when prices are within the tolerance.
- Marketplaces are always lowest tier.


## Affiliate redirects & analytics
- Redirect endpoint: `GET /r/:vendor/:id?url=<encodedProductUrl>`
- Logs clicks to `analytics/clicks.json`
- Affiliate IDs (set in Render → Environment): `AMAZON_TAG`, `EBAY_CAMPID`, `BH_KBID`, `MICROCENTER_AFF`, `NEWEGG_AFF`
- Disclosure modal appears on first outbound click; user can opt into "Always allow".

## Marketplace controls
- `ENABLE_MARKETPLACES=false` hides eBay/Amazon Renewed by default.
- When enabled, items include `warning: "Marketplace listing — not verified"`.
