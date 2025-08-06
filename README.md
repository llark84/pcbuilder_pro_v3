# PC Builder Pro v3 — Trust-First + Optimized

**What’s new in v3**
- Local caching of recommendations (fast toggles)
- Shareable build link + auto-restore from URL
- Persistent builds in localStorage
- Debounced API calls for responsive sliders/toggles
- Progressive loading (skeletons) while results load
- Sale highlighting (price < MSRP)
- Compatibility confidence meter
- Reason tooltips
- Change history (Better build vs last result)
- Config-driven store display names/logos
- Keeps: Hybrid affiliate links, primary store grouping, optional-extras toggle

**Run on Replit**
```
npm install
npm start
```
Open the webview.

**Configure**
- `config.json` — set affiliate IDs and API keys
- `data/parts.json` & `data/accessories.json` — add items; use `msrp` for sale flags

**Notes**
- Price freshness is mocked; wire store APIs for live data.
- Respect robots.txt if you add scrapers.