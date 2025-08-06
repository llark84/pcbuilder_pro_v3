// server.js
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { normalizePart, normalizeAccessory, normalizePreset } from './lib/schema.js';
import { computeTotals, bestOffer } from './lib/priceEngine.js';
import { scoreBuild } from './lib/compatibility.js';
import { newShareId } from './lib/id.js';
import { getCache, setCache } from './lib/cache.js';
import { log } from './lib/logger.js';
import { fetchFromVendors } from './adapters/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '2mb' }));

// Simple request ID & minimal rate-limit
app.use((req, res, next) => { req.rid = Math.random().toString(36).slice(2, 8); next(); });
const rate = new Map();
app.use((req, res, next) => {
  const ip = req.ip ?? 'unknown';
  const now = Date.now();
  const windowMs = 10_000;
  const limit = 20;
  const arr = (rate.get(ip) ?? []).filter(t => now - t < windowMs);
  arr.push(now);
  rate.set(ip, arr);
  if (arr.length > limit) return res.status(429).json({ error: 'Too many requests' });
  next();
});

// Data loaders (replace with real adapters later)
const loadJson = (rel) => JSON.parse(fs.readFileSync(path.join(__dirname, rel), 'utf-8'));
const partsJson = fs.existsSync(path.join(__dirname, 'data/parts.json')) ? loadJson('data/parts.json') : [];
const accessoriesJson = fs.existsSync(path.join(__dirname, 'data/accessories.json')) ? loadJson('data/accessories.json') : [];
const presetsJson = fs.existsSync(path.join(__dirname, 'data/presets.json')) ? loadJson('data/presets.json') : [];

// Endpoints
app.get('/api/parts', (req, res) => {
  const out = partsJson.map(normalizePart);
  res.json(out);
});

app.get('/api/accessories', (req, res) => {
  const out = accessoriesJson.map(normalizeAccessory);
  res.json(out);
});

app.get('/api/presets', (req, res) => {
  const out = presetsJson.map(normalizePreset);
  res.json(out);
});

app.post('/api/price', (req, res) => {
  const key = `price:${JSON.stringify(req.body || {})}`;
  const hit = getCache(key);
  if (hit) return res.json(hit);
  const items = (req.body?.items ?? []).map(normalizePart);
  const totals = computeTotals(items, { includeTax: !!req.body.includeTax, taxRate: Number(req.body.taxRate ?? 0) });
  const vendor = bestOffer(items);
  const out = { totals, bestVendor: vendor?.price?.vendor ?? 'unknown' };
  setCache(key, out);
  res.json(out);
});

app.post('/api/compatibility', (req, res) => {
  const build = Object.fromEntries(
    Object.entries(req.body ?? {}).map(([k, v]) => [k, v ? normalizePart(v) : v])
  );
  res.json(scoreBuild(build));
});

// Share store (replace with Redis/db in prod)
const shareStore = new Map();
app.post('/api/share', (req, res) => {
  const id = newShareId();
  shareStore.set(id, { build: req.body?.build ?? {}, createdAt: Date.now() });
  res.json({ id, url: `/build/${id}` });
});
app.get('/api/share/:id', (req, res) => {
  const data = shareStore.get(req.params.id);
  if (!data) return res.status(404).json({ error: 'Not found' });
  res.json(data);
});

// Static


// Search parts via vendor adapters (stubs or live depending on env)
app.post('/api/parts/search', async (req, res) => {
  try {
    const q = String(req.body?.query || '').trim();
    const vendors = Array.isArray(req.body?.vendors) ? req.body.vendors : [];
    if (!q) return res.status(400).json({ error: 'query is required' });
    const parts = await fetchFromVendors(q, vendors);
    res.json(parts);
  } catch (e) {
    console.error('search error', e);
    res.status(500).json({ error: 'Search failed' });
  }
});


// ---- Affiliate redirect + click tracking ----
import fs from 'fs';
import path from 'path';

const analyticsDir = path.join(__dirname, 'analytics');
const clicksFile = path.join(analyticsDir, 'clicks.json');
if (!fs.existsSync(analyticsDir)) fs.mkdirSync(analyticsDir, { recursive: true });
if (!fs.existsSync(clicksFile)) fs.writeFileSync(clicksFile, '[]', 'utf-8');

function appendClickLog(entry){
  try {
    const arr = JSON.parse(fs.readFileSync(clicksFile, 'utf-8'));
    arr.push(entry);
    fs.writeFileSync(clicksFile, JSON.stringify(arr, null, 2), 'utf-8');
  } catch (e) {
    console.error('click log error', e);
  }
}

function addQueryParam(url, key, value){
  try {
    const u = new URL(url);
    u.searchParams.set(key, value);
    return u.toString();
  } catch {
    // If invalid URL, return original
    return url;
  }
}

function buildAffiliateUrl(vendor, rawUrl, ctx={}){
  let out = rawUrl || '';
  const v = (vendor||'').trim();
  // Example placeholders; replace with your actual IDs in Render env
  const amazonTag = process.env.AMAZON_TAG;
  const ebayCampId = process.env.EBAY_CAMPID;
  const bhKbid = process.env.BH_KBID;
  const mcAff = process.env.MICROCENTER_AFF;
  const neweggAff = process.env.NEWEGG_AFF;
  const utm = 'utm_source=builder&utm_medium=affiliate&utm_campaign=autogen';

  if (v === 'Amazon' || v === 'Amazon Renewed' || v === 'Amazon Marketplace'){
    if (amazonTag) out = addQueryParam(out, 'tag', amazonTag);
  } else if (v === 'eBay'){
    if (ebayCampId) out = addQueryParam(out, 'campid', ebayCampId);
  } else if (v === 'B&H' || v === 'B&H Photo'){
    if (bhKbid) out = addQueryParam(out, 'KBID', bhKbid);
  } else if (v === 'Micro Center'){
    if (mcAff) out = addQueryParam(out, 'aff', mcAff);
  } else if (v === 'Newegg'){
    if (neweggAff) out = addQueryParam(out, 'nm_mc', neweggAff);
  }
  // Always add UTM
  try { const u=new URL(out); if (!u.search.includes('utm_')) out = out + (u.search ? '&' : '?') + utm; } catch {}

  return out;
}

// Redirect route: /r/:vendor/:id?url=<encoded>
app.get('/r/:vendor/:id', (req, res) => {
  const vendor = decodeURIComponent(req.params.vendor || '');
  const id = decodeURIComponent(req.params.id || '');
  const raw = req.query.url ? decodeURIComponent(req.query.url) : '';
  const target = buildAffiliateUrl(vendor, raw, { id, referer: req.get('referer') });

  appendClickLog({
    ts: new Date().toISOString(),
    ip: req.ip,
    ua: req.get('user-agent'),
    vendor,
    partId: id,
    target: target || raw || '',
    referer: req.get('referer') || ''
  });

  if (!target){
    return res.status(400).send('Missing target URL');
  }
  res.redirect(target);
});

// Summary endpoint (simple EPC prep; expects you to import earnings later)
app.get('/api/analytics/clicks', (req, res) => {
  try {
    const arr = JSON.parse(fs.readFileSync(clicksFile, 'utf-8'));
    res.json({ count: arr.length, items: arr.slice(-200) });
  } catch (e) {
    res.status(500).json({ error: 'Could not read clicks' });
  }
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('/build/:id', (req, res) => {
  // Simple client route; frontend will fetch the share
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  log('ERR', req.rid, err?.stack || err);
  res.status(500).json({ error: 'Internal error', rid: req.rid });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => log(`pcbuilder_pro_v3 listening on ${PORT}`));


// ---- BEGIN: Imported legacy custom routes (from server.legacy.js) ----
// NOTE: This block preserves original endpoints not present in the fixed baseline.
// You may want to deduplicate || adapt them to the normalized schema.
// --- Legacy server source (commented) ---
// import express from 'express';
// import fs from 'fs';
// import path from 'path';
// import cors from 'cors';
// import cookieParser from 'cookie-parser';
// import fetch from 'node-fetch';
// import { fileURLToPath } from 'url';
// 
// const __filename = fileURLToPath(import.meta.url);
// const __dirname = path.dirname(__filename);
// 
// const app = express();
// app.use(cors());
// app.use(express.json());
// app.use(cookieParser());
// 
// // Paths
// const DATA_DIR = path.join(__dirname, 'data');
// const PUB_DIR  = path.join(__dirname, 'public');
// 
// // Helpers
// const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf-8'));
// 
// // Load data
// const PARTS = readJSON(path.join(DATA_DIR, 'parts.json'));
// const PRESETS = readJSON(path.join(DATA_DIR, 'presets.json'));
// const ACCESSORIES = readJSON(path.join(DATA_DIR, 'accessories.json'));
// const INTEGRITY = JSON.parse(fs.readFileSync(path.join(__dirname, 'integrity_report.json'), 'utf-8'));
// 
// // Live parts cache (prices, availability, live score)
// const PARTS_CACHE_FP = path.join(DATA_DIR, 'parts_cache.json');
// function readPartsCache(){
//   try { return JSON.parse(fs.readFileSync(PARTS_CACHE_FP,'utf-8')); } catch(e){ return { lastRefreshed:null, categories:{} }; }
// }
// function writePartsCache(obj){
//   fs.writeFileSync(PARTS_CACHE_FP, JSON.stringify(obj, null, 2));
// }
// let PARTS_CACHE = readPartsCache();
// 
// 
// // --- Compatibility ---
// 
// // === Trust‑Grade Compatibility Engine ===
// // Returns { score, issues:[{category,severity,msg}], confidence:'Verified|Likely|Unknown' }
// function checkCompatibility(build) {
//   const issues = [];
//   const add = (category, severity, msg) => issues.push({ category, severity, msg });
// 
//   const cpu = PARTS.cpu?.find(p => p.id === build.cpu) || null;
//   const mobo = PARTS.motherboard?.find(p => p.id === build.motherboard) || null;
//   const ram = PARTS.ram?.find(p => p.id === build.ram) || null;
//   const gpu = PARTS.gpu?.find(p => p.id === build.gpu) || null;
//   const psu = PARTS.psu?.find(p => p.id === build.psu) || null;
//   const caseItem = PARTS.case?.find(p => p.id === build.case) || null;
//   const cooler = PARTS.cooler?.find(p => p.id === build.cooler) || null;
//   const storage = PARTS.storage?.find(p => p.id === build.storage) || null;
//   const extras = (build.extras || []).map(id => (ACCESSORIES||[]).find(a=>a.id===id)).filter(Boolean);
// 
//   // 1) CPU <-> Motherboard
//   if (cpu && mobo) {
//     if (cpu.socket && mobo.socket && cpu.socket !== mobo.socket) add('CPU/Motherboard','error','CPU socket and motherboard socket do not match');
//     if (cpu.chipsetGen && mobo.chipsetGen && cpu.chipsetGen !== mobo.chipsetGen) add('CPU/Motherboard','warn','Chipset generation mismatch; may require BIOS update');
//     if (cpu.tdp_w && mobo.cpuTdpMax_w && cpu.tdp_w > mobo.cpuTdpMax_w) add('CPU/Motherboard','warn','CPU TDP may exceed motherboard VRM design');
//   } else {
//     add('CPU/Motherboard','info','Insufficient data to verify CPU ↔ motherboard fully');
//   }
// 
//   // 2) RAM <-> Motherboard
//   if (ram && mobo) {
//     if (ram.type && mobo.ramType && ram.type !== mobo.ramType) add('Memory','error','RAM type does not match motherboard spec');
//     if (ram.speed_mtz && mobo.maxRamSpeed_mtz && ram.speed_mtz > mobo.maxRamSpeed_mtz) add('Memory','warn','RAM speed above board’s rated max; will downclock');
//     if (ram.modules && mobo.dimms && ram.modules > mobo.dimms) add('Memory','error','More RAM modules than DIMM slots');
//     if (ram.capacity_gb && mobo.maxRam_gb && ram.capacity_gb > mobo.maxRam_gb) add('Memory','error','RAM capacity exceeds motherboard maximum');
//   } else {
//     add('Memory','info','Insufficient data to verify RAM fully');
//   }
// 
//   // 3) GPU <-> Case & PSU
//   if (gpu) {
//     if (caseItem) {
//       if (gpu.length_mm && caseItem.maxGpuLength_mm && gpu.length_mm > caseItem.maxGpuLength_mm) add('GPU/Case','error','GPU length exceeds case clearance');
//       if (gpu.height_slots && caseItem.maxGpuSlots && gpu.height_slots > caseItem.maxGpuSlots) add('GPU/Case','warn','GPU thickness (slots) may block adjacent slots');
//     } else add('GPU/Case','info','Case data missing for GPU fit');
//     if (psu) {
//       const cpuT = (cpu?.tdp_w || 0);
//       const gpuT = (gpu?.tdp_w || gpu?.reqWatt || 0);
//       const other = 75; // fans, drives, overhead
//       const need = Math.round((cpuT + gpuT + other) * 1.25); // 25% headroom
//       if (psu.watt && need && psu.watt < need) add('Power','error',`PSU wattage (${psu.watt}W) may be insufficient; est need ~${need}W`);
//       // Connectors
//       const needCon = gpu.powerConnectors || []; // e.g., ['8pin+8pin'] || ['12VHPWR-16pin']
//       const haveCon = psu.connectors || [];      // e.g., ['8pin','8pin','24pin','CPU8pin']
//       if (needCon.length && haveCon.length) {
//         const have = haveCon.join(',').toLowerCase();
//         const ok = needCon.every(req => have.includes(req.toLowerCase().replace(' ','')));
//         if (!ok) add('Power','error','PSU may not have required GPU power connectors');
//       }
//     } else add('Power','info','PSU data missing to validate GPU power needs');
//   }
// 
//   // 4) Motherboard <-> Case form factor
//   if (mobo && caseItem) {
//     if (mobo.formFactor && caseItem.formFactors && !caseItem.formFactors.includes(mobo.formFactor)) {
//       add('Form Factor','error',`Motherboard ${mobo.formFactor} not supported by case`);
//     }
//   } else add('Form Factor','info','Insufficient data to confirm motherboard fit in case');
// 
//   // 5) Cooler <-> Case & RAM
//   if (cooler) {
//     if (caseItem && cooler.height_mm && caseItem.maxCoolerHeight_mm && cooler.height_mm > caseItem.maxCoolerHeight_mm) add('Cooling','error','CPU cooler height exceeds case clearance');
//     if (ram && cooler.ramClearance_mm && ram.height_mm && ram.height_mm > cooler.ramClearance_mm) add('Cooling','warn','Tall RAM may conflict with air cooler; consider low-profile RAM || AIO');
//     if (cooler.radiator_mm && caseItem && caseItem.radiatorSupport_mm && !caseItem.radiatorSupport_mm.includes(cooler.radiator_mm)) add('Cooling','warn','Case may not support selected AIO radiator size');
//   }
// 
//   // 6) Storage ports & bays
//   if (storage && mobo) {
//     if (storage.interface === 'NVMe' && !mobo.m2Slots) add('Storage','warn','Motherboard M.2 slot count unknown; verify NVMe support');
//     if (storage.interface === 'SATA' && mobo.sataPorts === 0) add('Storage','error','No SATA ports available for selected drive');
//   }
// 
//   // 7) Front panel / RGB headers (if extras include RGB items)
//   if (mobo && extras.length) {
//     const hasARGB = (mobo.headers||[]).includes('ARGB-3pin');
//     const hasRGB = (mobo.headers||[]).includes('RGB-4pin');
//     extras.forEach(x=>{
//       if (x.requires === 'ARGB-3pin' && !hasARGB) add('RGB/Headers','warn','Selected ARGB accessory requires 3‑pin ARGB header not present');
//       if (x.requires === 'RGB-4pin' && !hasRGB) add('RGB/Headers','warn','Selected RGB accessory requires 4‑pin RGB header not present');
//     });
//   }
// 
//   // Compute score based on severity
//   const weights = { error: 30, warn: 15, info: 5 };
//   let score = 100 - issues.reduce((acc,i)=> acc + (weights[i.severity]||0), 0);
//   score = Math.max(0, Math.min(100, score));
// 
//   // Confidence label: depends on number of 'info' (unknowns) and presence of errors
//   const hasError = issues.some(i=>i.severity==='error');
//   const infoCount = issues.filter(i=>i.severity==='info').length;
//   const confidence = hasError ? 'Unknown' : (infoCount <= 1 ? 'Verified' : 'Likely');
// 
//   return { score, issues, confidence };
// }
// 
// 
// // --- Guided wizard suggestion ---
// function suggestBuild({ purpose='gaming', budget=1200, size='itx', futureproof='medium', silence='balanced' }) {
//   const pick = (arr, targetPrice) => {
//     const withLive = arr.map(p => {
//       const cat = p.__cat || null;
//       let live = null;
//       try {
//         const cats = PARTS_CACHE.categories || {};
//         const list = (cat && cats[cat]) ? cats[cat] : [];
//         live = list.find(x => x.id === p.id) || null;
//       } catch(e){}
//       const score = (live && typeof live.score === 'number') ? live.score : (p.score||0);
//       const price = (live && typeof live.price === 'number') ? live.price : (p.price||0);
//       return { ...p, __live: live, __score: score, __price: price };
//     });
//     const sorted = [...withLive].sort((a,b) => (b.__score||0) - (a.__score||0));
//     return sorted.find(p => (p.__price||0) <= targetPrice) || sorted[0];
//   };
// 
//   const budgetW = Math.max(700, Math.min(3500, budget));
//   const gpuBudget = Math.floor(budgetW * 0.35);
//   const cpuBudget = Math.floor(budgetW * 0.20);
//   const restBudget = budgetW - gpuBudget - cpuBudget;
// 
//   const gpu = pick(PARTS.gpu, gpuBudget);
//   const cpu = pick(PARTS.cpu, cpuBudget);
//   const motherboard = PARTS.motherboard.find(m => m.socket === cpu.socket) || PARTS.motherboard[0];
//   const ram = pick(PARTS.ram, Math.min(180, Math.floor(restBudget * 0.2)));
//   const storage = pick(PARTS.storage, Math.min(200, Math.floor(restBudget * 0.3)));
//   const psu = pick(PARTS.psu, Math.min(160, Math.floor(restBudget * 0.2)));
//   const caseItem = PARTS.case.find(c => (size === 'atx' ? c.form==='ATX' : c.form!=='ATX')) || PARTS.case[0];
//   const cooler = pick(PARTS.cooler, 120);
// 
//   const build = { cpu: cpu.id, motherboard: motherboard.id, ram: ram.id, gpu: gpu.id, storage: storage.id, psu: psu.id, case: caseItem.id, cooler: cooler.id };
//   const comp = checkCompatibility(build);
//   const rationale = {
//     cpu: `${cpu.brand||''} ${cpu.model||''} chosen for ${purpose} within ~$${cpuBudget}`,
//     gpu: `${gpu.brand||''} ${gpu.model||''} best fit under ~$${gpuBudget} for ${purpose}`,
//     motherboard: `Socket match for CPU (${cpu.socket}); modern connectivity`,
//     ram: `${ram.size_gb||''}GB ${ram.type||''} for smooth ${purpose}`,
//     storage: `${storage.size_gb||''}GB ${storage.type||''} prioritizing speed & space`,
//     psu: `${psu.watt||''}W provides headroom for CPU/GPU`,
//     case: `${caseItem.form||''} form factor to fit your size choice (${size.toUpperCase()})`,
//     cooler: `Keeps CPU stable for ${purpose} with ${silence} acoustics`
//   };
//   return { build, rationale, compatibility: comp };
// }
// 
// // --- Price adapters ---
// // ---- Retailer Adapters (wire these with real APIs when keys are present) ----
// async function adapterAmazon(parts){
//   // Example using Amazon PA-API v5 (pseudo):
//   // const tag = process.env.AMAZON_PARTNER_TAG; const key = process.env.AMAZON_ACCESS_KEY; const secret = process.env.AMAZON_SECRET_KEY;
//   // 1) Map your parts (SKU/ASIN) -> PA-API batch request
//   // 2) Sum offer prices, compute shipping (Prime likely 0), return shape
//   return null;
// }
// async function adapterNewegg(parts){
//   // Use public search endpoints || affiliate feeds if available
//   return null;
// }
// async function adapterMicroCenter(parts){ return null; }
// async function adapterBH(parts){ return null; }
// async function adapterASUS(parts){ return null; }
// async function adapterMSI(parts){ return null; }
// async function adapterGigabyte(parts){ return null; }
// async function adapterEVGA(parts){ return null; }
// async function adapterDell(parts){ return null; }
// async function adapterEbay(parts){ return null; }
// async function adapterAmazonRenewed(parts){ return null; }
// 
// async function quoteAmazon(parts){ return null; }
// async function quoteNewegg(parts){ return null; }
// async function quoteMicroCenter(parts){ return null; }
// 
// // Shipping estimator
// function estimateShipping(retailer, subtotal){
//   const base = { 'Amazon': 0, 'Newegg': 8.99, 'MicroCenter': 9.99, 'B&H': 7.99,
//                  'ASUS': 6.99, 'MSI': 6.99, 'Gigabyte': 6.99, 'EVGA': 9.99, 'Dell': 0,
//                  'eBay': 12.99, 'Amazon Renewed': 6.99 };
//   const fee = base[retailer] ?? 9.99;
//   return subtotal > 500 ? Math.max(0, fee - 5) : fee;
// }
// 
// 
// // ---- Price Adapter Config & Cache ----
// const PRICE_TTL_MS = 10 * 60 * 1000; // 10 minutes
// 
// // ---- Async helpers ----
// const DEFAULT_TIMEOUT_MS = 5000;
// function withTimeout(promise, ms=DEFAULT_TIMEOUT_MS){
//   return Promise.race([
//     promise,
//     new Promise((_,rej)=> setTimeout(()=> rej(new Error('timeout')), ms))
//   ]);
// }
// async function retry(fn, times=2, delayMs=250){
//   let lastErr;
//   for(let i=0;i<=times;i++){
//     try { return await fn(); } catch(e){ lastErr = e; await new Promise(r=> setTimeout(r, delayMs)); }
//   }
//   throw lastErr;
// }
// 
// // ---- Parts lookup ----
// function getPartsByIds(ids){
//   const idx = {};
//   const cats = Object.keys(PARTS||{});
//   for (const cat of cats){
//     for (const item of PARTS[cat]){
//       idx[item.id] = { ...item, __cat: cat };
//     }
//   }
//   return ids.map(x=> idx[x.id] || { id: x.id, __cat: null });
// }
// 
// // ---- Region detection (stub) ----
// function getRegionFromReq(req){
//   // TODO: plug geoip-lite || upstream header. Default to US for now.
//   return 'US';
// }
// 
// const priceCache = new Map(); // key -> { ts, data }
// 
// function cacheGet(key){
//   const row = priceCache.get(key);
//   if(!row) return null;
//   if(Date.now() - row.ts > PRICE_TTL_MS){ priceCache.delete(key); return null; }
//   return row.data;
// }
// function cacheSet(key, data){ priceCache.set(key, { ts: Date.now(), data }); }
// 
// // Read adapter toggles from env (default on)
// const ENABLE_ADAPTERS = {
//   AMAZON: process.env.ENABLE_ADAPTER_AMAZON !== '0',
//   NEWEGG: process.env.ENABLE_ADAPTER_NEWEGG !== '0',
//   MICRO_CENTER: process.env.ENABLE_ADAPTER_MICROCENTER !== '0',
//   BH: process.env.ENABLE_ADAPTER_BH !== '0',
//   ASUS: process.env.ENABLE_ADAPTER_ASUS !== '0',
//   MSI: process.env.ENABLE_ADAPTER_MSI !== '0',
//   GIGABYTE: process.env.ENABLE_ADAPTER_GIGABYTE !== '0',
//   EVGA: process.env.ENABLE_ADAPTER_EVGA !== '0',
//   DELL: process.env.ENABLE_ADAPTER_DELL !== '0',
//   EBAY: process.env.ENABLE_ADAPTER_EBAY !== '0',
//   AMAZON_RENEWED: process.env.ENABLE_ADAPTER_AMAZON_RENEWED !== '0',
// };
// 
// const TIERED_RETAILERS = {
//   T1: ['Amazon','Newegg','MicroCenter','B&H'],
//   T2: ['ASUS','MSI','Gigabyte','EVGA','Dell'],
//   T3: ['eBay','Amazon Renewed']
// };
// 
// 
// async function quoteFromRetailer(retailer, parts){
//   // hash key (simple) for cache
//   const key = retailer + ':' + (parts||[]).map(p=>p.id||'x').join(',');
//   const cached = cacheGet(key);
//   if(cached) return cached;
// 
//   let row = null;
//   try {
//     switch(retailer){
//       case 'Amazon':
//         if(ENABLE_ADAPTERS.AMAZON) row = await adapterAmazon(parts);
//         break;
//       case 'Newegg':
//         if(ENABLE_ADAPTERS.NEWEGG) row = await adapterNewegg(parts);
//         break;
//       case 'MicroCenter':
//         if(ENABLE_ADAPTERS.MICRO_CENTER) row = await adapterMicroCenter(parts);
//         break;
//       case 'B&H':
//         if(ENABLE_ADAPTERS.BH) row = await adapterBH(parts);
//         break;
//       case 'ASUS':
//         if(ENABLE_ADAPTERS.ASUS) row = await adapterASUS(parts);
//         break;
//       case 'MSI':
//         if(ENABLE_ADAPTERS.MSI) row = await adapterMSI(parts);
//         break;
//       case 'Gigabyte':
//         if(ENABLE_ADAPTERS.GIGABYTE) row = await adapterGigabyte(parts);
//         break;
//       case 'EVGA':
//         if(ENABLE_ADAPTERS.EVGA) row = await adapterEVGA(parts);
//         break;
//       case 'Dell':
//         if(ENABLE_ADAPTERS.DELL) row = await adapterDell(parts);
//         break;
//       case 'eBay':
//         if(ENABLE_ADAPTERS.EBAY) row = await adapterEbay(parts);
//         break;
//       case 'Amazon Renewed':
//         if(ENABLE_ADAPTERS.AMAZON_RENEWED) row = await adapterAmazonRenewed(parts);
//         break;
//     }
//   } catch(e){
//     // swallow adapter errors; we'll fallback
//   }
// 
//   if(!row){
//     // fallback deterministic mock (keeps UI working)
//     const hash = parts.length || 1;
//     const base = Math.max(300, hash * 120);
//     const multipliers = {
//       'Amazon': 1.00, 'Newegg': 1.02, 'MicroCenter': 0.98, 'B&H': 1.01,
//       'ASUS': 0.99, 'MSI': 1.03, 'Gigabyte': 1.02, 'EVGA': 1.04, 'Dell': 1.01,
//       'eBay': 0.97, 'Amazon Renewed': 0.95
//     };
//     const sub = Math.round(base * (multipliers[retailer] || 1.05));
//     const shipping = Math.round(estimateShipping(retailer, sub));
//     const total = sub + shipping;
//     const tier = TIERED_RETAILERS.T1.includes(retailer) ? 'T1' :
//                  TIERED_RETAILERS.T2.includes(retailer) ? 'T2' : 'T3';
//     row = { retailer, subtotal: sub, shipping, total, url: '#', tier };
//   }
// 
//   cacheSet(key, row);
//   return row;
// }
// 
// 
// 
// // --- Fit flags ---
// function computeFitFlags(build){
//   const cpu = PARTS.cpu?.find(p => p.id === build.cpu) || null;
//   const mobo = PARTS.motherboard?.find(p => p.id === build.motherboard) || null;
//   const ram = PARTS.ram?.find(p => p.id === build.ram) || null;
//   const gpu = PARTS.gpu?.find(p => p.id === build.gpu) || null;
//   const psu = PARTS.psu?.find(p => p.id === build.psu) || null;
//   const caseItem = PARTS.case?.find(p => p.id === build.case) || null;
//   const cooler = PARTS.cooler?.find(p => p.id === build.cooler) || null;
// 
//   const flags = { gpu_fit: true, cooler_fit: true, mobo_fit: true, power_ok: true };
//   if (gpu && caseItem && gpu.length_mm && caseItem.maxGpuLength_mm) flags.gpu_fit = gpu.length_mm <= caseItem.maxGpuLength_mm;
//   if (cooler && caseItem && cooler.height_mm && caseItem.maxCoolerHeight_mm) flags.cooler_fit = cooler.height_mm <= caseItem.maxCoolerHeight_mm;
//   if (mobo && caseItem && mobo.formFactor && caseItem.formFactors) flags.mobo_fit = (caseItem.formFactors||[]).includes(mobo.formFactor);
//   if (psu && gpu){
//     const need = Math.round(((cpu?.tdp_w||0) + (gpu?.tdp_w||gpu?.reqWatt||0) + 75) * 1.25);
//     if (psu.watt) flags.power_ok = psu.watt >= need;
//   }
//   return flags;
// }
// 
// // --- Digest summarizer ---
// function summarizeForBeginner(compat, best){
//   const msgs = [];
//   // choose up to 2 non-info issues for surface
//   const critical = (compat.issues||[]).filter(i=> i.severity!=='info').slice(0,2);
//   for (const i of critical){
//     msgs.push(i.msg);
//   }
//   return {
//     score: compat.score,
//     confidence: compat.confidence,
//     bestRetailer: best ? best.retailer : null,
//     bestTotal: best ? best.total : null,
//     highlights: msgs
//   };
// }
// 
// // --- API ---
// 
// app.get('/api/parts', (req,res)=> res.json(PARTS));
// app.get('/api/presets', (req,res)=> res.json(PRESETS));
// app.get('/api/accessories', (req,res)=> res.json(ACCESSORIES));
// 
// app.get('/api/accessories/grouped', (req,res)=>{
//   try {
//     const acc = ACCESSORIES || [];
//     const groups = {};
//     for (const a of acc){
//       const g = a.group || 'Other';
//       if(!groups[g]) groups[g] = [];
//       groups[g].push(a);
//     }
//     res.json({ groups });
//   } catch(e){
//     res.status(500).json({ error: 'Failed to group accessories' });
//   }
// });
// 
// app.get('/api/integrity', (req,res)=> res.json({ lastVerified: INTEGRITY.lastVerified || INTEGRITY.timestamp || null }));
// 
// app.post('/api/compatibility', (req,res)=> {
//   const { build, manualOverride=false } = req.body || {};
//   const result = checkCompatibility(build || {});
//   if (manualOverride) {
//     result.overrideAccepted = true;
//     result.score = Math.max(result.score, 85);
//   }
//   res.json(result);
// });
// 
// app.post('/api/suggest', (req,res)=>{
//   const out = suggestBuild(req.body||{});
//   res.json(out);
// });
// 
// app.post('/api/priceQuote', async (req,res)=> {
//   const { parts=[] } = req.body || {};
//   const results = [];
//   const adapters = [quoteAmazon, quoteNewegg, quoteMicroCenter];
//   for (const fn of adapters){
//     try { const q = await fn(parts); if(q) results.push(q); } catch(e){}
//   }
//   if(results.length===0){
//     const base = Math.max(300, parts.length * 120);
//     const retailers = ['Amazon','Newegg','MicroCenter'];
//     for (let i=0;i<retailers.length;i++){
//       const r = retailers[i];
//       const subtotal = Math.round(base*(0.95+i*0.03));
//       const shipping = Math.round(estimateShipping(r, subtotal));
//       results.push({ retailer: r, subtotal, shipping, total: subtotal+shipping, url: '#', tier: 'T1' });
//     }
//   }
//   const best = results.reduce((a,b)=> a.total<=b.total?a:b);
//   res.json({ quotes: results, best });
// });
// 
// app.post('/api/priceQuoteMulti', async (req,res)=>{
//   const { parts=[], maxPerTier=3, includeTiers=['T1','T2','T3'] } = req.body || {};
// 
//   let results = [];
//   for (const tier of includeTiers){
//     const names = TIERED_RETAILERS[tier] || [];
//     const tierQuotes = [];
//     for (const r of names){
//       try { const q = await quoteFromRetailer(r, parts); if(q) tierQuotes.push(q); } catch(e){}
//     }
//     tierQuotes.sort((a,b)=> a.total - b.total);
//     results = results.concat(tierQuotes.slice(0, maxPerTier));
//   }
// 
//   const t1 = results.filter(r=> r.tier==='T1');
//   const t2 = results.filter(r=> r.tier==='T2');
//   if (includeTiers.includes('T1') && includeTiers.includes('T2') && t2.length < t1.length){
//     const remaining = (TIERED_RETAILERS.T2 || []).filter(n=> !t2.find(x=>x.retailer===n));
//     for (const r of remaining){
//       if (t2.length >= t1.length) break;
//       try { const q = await quoteFromRetailer(r, parts); if(q) { results.push(q); t2.push(q);} } catch(e){}
//     }
//   }
// 
//   results.sort((a,b)=> a.total - b.total);
//   const best = results[0] || null;
//   res.json({ quotes: results, best });
// });
// 
// // Alerts subscribe (no 'await' misuse)
// app.post('/api/alerts/subscribe', (req,res)=>{
//   const { email, parts=[] } = req.body||{};
//   if(!email || !String(email).includes('@')) return res.status(400).json({ ok:false, error:'Valid email required' });
//   const entry = { email, parts, createdAt: new Date().toISOString() };
//   try {
//     const fp = path.join(DATA_DIR, 'alerts.json');
//     let arr = [];
//     try { arr = JSON.parse(fs.readFileSync(fp,'utf-8')); } catch(e){ arr = []; }
//     arr.push(entry);
//     fs.writeFileSync(fp, JSON.stringify(arr,null,2));
//     return res.json({ ok:true });
//   } catch(e){
//     return res.status(500).json({ ok:false, error:'Failed to save alert' });
//   }
// });
// 
// // Short link build storage
// const BUILDS_FP = path.join(DATA_DIR, 'builds.json');
// function readBuilds(){ try { return JSON.parse(fs.readFileSync(BUILDS_FP,'utf-8')); } catch(e){ return {}; } }
// function writeBuilds(obj){ fs.writeFileSync(BUILDS_FP, JSON.stringify(obj,null,2)); }
// 
// app.post('/api/builds', (req,res)=>{
//   const { build } = req.body || {};
//   if(!build || typeof build !== 'object') return res.status(400).json({error:'build required'});
//   const id = Math.random().toString(36).slice(2,8);
//   const all = readBuilds();
//   all[id] = { build, createdAt: new Date().toISOString() };
//   writeBuilds(all);
//   res.json({ id });
// });
// 
// app.get('/api/builds/:id', (req,res)=>{
//   const all = readBuilds();
//   const row = all[req.params.id];
//   if(!row) return res.status(404).json({error:'not found'});
//   res.json(row);
// });
// 
// // Savepoint snapshot
// app.post('/api/savepoint', (req,res)=>{
//   const stamp = new Date().toISOString().replace(/[:.]/g,'-');
//   const outDir = path.join(__dirname, 'snapshots', stamp);
//   fs.mkdirSync(outDir, { recursive: true });
//   const files = ['integrity_report.json', path.join('data','builds.json'), path.join('data','alerts.json')];
//   for(const p of files){
//     const src = path.join(__dirname, p);
//     const dest = path.join(outDir, p.split(path.sep).pop());
//     try { fs.copyFileSync(src, dest); } catch(e){}
//   }
//   res.json({ ok:true, snapshot: stamp });
// });
// 
// // Serve static
// 

// ---- Affiliate redirect + click tracking ----
import fs from 'fs';
import path from 'path';

const analyticsDir = path.join(__dirname, 'analytics');
const clicksFile = path.join(analyticsDir, 'clicks.json');
if (!fs.existsSync(analyticsDir)) fs.mkdirSync(analyticsDir, { recursive: true });
if (!fs.existsSync(clicksFile)) fs.writeFileSync(clicksFile, '[]', 'utf-8');

function appendClickLog(entry){
  try {
    const arr = JSON.parse(fs.readFileSync(clicksFile, 'utf-8'));
    arr.push(entry);
    fs.writeFileSync(clicksFile, JSON.stringify(arr, null, 2), 'utf-8');
  } catch (e) {
    console.error('click log error', e);
  }
}

function addQueryParam(url, key, value){
  try {
    const u = new URL(url);
    u.searchParams.set(key, value);
    return u.toString();
  } catch {
    // If invalid URL, return original
    return url;
  }
}

function buildAffiliateUrl(vendor, rawUrl, ctx={}){
  let out = rawUrl || '';
  const v = (vendor||'').trim();
  // Example placeholders; replace with your actual IDs in Render env
  const amazonTag = process.env.AMAZON_TAG;
  const ebayCampId = process.env.EBAY_CAMPID;
  const bhKbid = process.env.BH_KBID;
  const mcAff = process.env.MICROCENTER_AFF;
  const neweggAff = process.env.NEWEGG_AFF;
  const utm = 'utm_source=builder&utm_medium=affiliate&utm_campaign=autogen';

  if (v === 'Amazon' || v === 'Amazon Renewed' || v === 'Amazon Marketplace'){
    if (amazonTag) out = addQueryParam(out, 'tag', amazonTag);
  } else if (v === 'eBay'){
    if (ebayCampId) out = addQueryParam(out, 'campid', ebayCampId);
  } else if (v === 'B&H' || v === 'B&H Photo'){
    if (bhKbid) out = addQueryParam(out, 'KBID', bhKbid);
  } else if (v === 'Micro Center'){
    if (mcAff) out = addQueryParam(out, 'aff', mcAff);
  } else if (v === 'Newegg'){
    if (neweggAff) out = addQueryParam(out, 'nm_mc', neweggAff);
  }
  // Always add UTM
  try { const u=new URL(out); if (!u.search.includes('utm_')) out = out + (u.search ? '&' : '?') + utm; } catch {}

  return out;
}

// Redirect route: /r/:vendor/:id?url=<encoded>
app.get('/r/:vendor/:id', (req, res) => {
  const vendor = decodeURIComponent(req.params.vendor || '');
  const id = decodeURIComponent(req.params.id || '');
  const raw = req.query.url ? decodeURIComponent(req.query.url) : '';
  const target = buildAffiliateUrl(vendor, raw, { id, referer: req.get('referer') });

  appendClickLog({
    ts: new Date().toISOString(),
    ip: req.ip,
    ua: req.get('user-agent'),
    vendor,
    partId: id,
    target: target || raw || '',
    referer: req.get('referer') || ''
  });

  if (!target){
    return res.status(400).send('Missing target URL');
  }
  res.redirect(target);
});

// Summary endpoint (simple EPC prep; expects you to import earnings later)
app.get('/api/analytics/clicks', (req, res) => {
  try {
    const arr = JSON.parse(fs.readFileSync(clicksFile, 'utf-8'));
    res.json({ count: arr.length, items: arr.slice(-200) });
  } catch (e) {
    res.status(500).json({ error: 'Could not read clicks' });
  }
});

app.use(express.static(PUB_DIR));
// 
// // Fallback
// app.get('*', (req,res)=> res.sendFile(path.join(PUB_DIR, 'index.html')));
// 
// const PORT = process.env.PORT || 3000;
// app.listen(PORT, ()=> console.log(`PC Builder Pro v3 running on ${PORT}`));
// 
// 
// // === Data Validation ===
// app.get('/api/validateData', (req,res)=>{
//   const required = {
//     cpu: ['id','brand','model','socket','tdp_w','chipsetGen'],
//     motherboard: ['id','brand','model','socket','ramType','formFactor','m2Slots','sataPorts','dimms','maxRam_gb','maxRamSpeed_mtz','headers','cpuTdpMax_w','chipsetGen'],
//     ram: ['id','brand','model','type','speed_mtz','modules','capacity_gb','height_mm'],
//     gpu: ['id','brand','model','length_mm','height_slots','tdp_w','powerConnectors','reqWatt'],
//     psu: ['id','brand','model','watt','connectors'],
//     case: ['id','brand','model','formFactors','maxGpuLength_mm','maxGpuSlots','maxCoolerHeight_mm','radiatorSupport_mm'],
//     cooler: ['id','brand','model','height_mm','radiator_mm','ramClearance_mm'],
//     storage: ['id','brand','model','interface','size_gb','type']
//   };
//   const report = {};
//   for (const cat of Object.keys(required)){
//     const arr = PARTS[cat] || [];
//     const fields = required[cat];
//     let missing = 0, total = arr.length*fields.length;
//     arr.forEach(p=> fields.forEach(f=> { if (!(f in p)) missing++; }));
//     report[cat] = { items: arr.length, required: fields.length, missingFields: missing, completeness: total? Math.round((1 - missing/total)*100) : 0 };
//   }
//   res.json({ ok:true, report });
// });
// 
// 
// app.post('/api/summary', async (req,res)=>{
//   try{
//     const { build } = req.body || {};
//     const compat = checkCompatibility(build||{});
//     // get multi-tier price best (keep Tier2 parity)
//     const parts = Object.values(build||{}).map(id => ({ id }));
//     const pq = await (await fetch('http://localhost:'+ (process.env.PORT||3000) +'/api/priceQuoteMulti', {
//       method:'POST', headers:{'Content-Type':'application/json'},
//       body: JSON.stringify({ parts, includeTiers:['T1','T2'], maxPerTier:3 })
//     })).json();
//     const best = pq.best || null;
// 
//     const digest = summarizeForBeginner(compat, best);
//     const fit = computeFitFlags(build||{});
//     res.json({ ok:true, digest, fit });
//   }catch(e){
//     // If local fetch fails (same-process), compute a local best using adapters
//     const { build } = req.body || {};
//     const compat = checkCompatibility(build||{});
//     const parts = Object.values(build||{}).map(id => ({ id }));
//     // fallback: call quoteFromRetailer for key retailers
//     const names = ['Amazon','Newegg','MicroCenter','B&H','ASUS','MSI','Gigabyte','EVGA','Dell'];
//     const all = [];
//     for (const n of names){
//       try { const q = await quoteFromRetailer(n, parts); if(q) all.push(q);} catch(_){}
//     }
//     all.sort((a,b)=> a.total - b.total);
//     const best = all[0] || null;
//     const digest = summarizeForBeginner(compat, best);
//     const fit = computeFitFlags(build||{});
//     res.json({ ok:true, digest, fit, fallback:true });
//   }
// });
// 
// 
// app.post('/api/expertReport', (req,res)=>{
//   const { build } = req.body || {};
//   const compat = checkCompatibility(build||{});
//   const fit = computeFitFlags(build||{});
//   res.json({ ok:true, compat, fit });
// });
// 
// 
// app.post('/api/extras/recommend', (req,res)=>{
//   const { build={}, purpose='gaming' } = req.body || {};
//   const caseItem = PARTS.case?.find(p => p.id === build.case) || null;
//   const mobo = PARTS.motherboard?.find(p => p.id === build.motherboard) || null;
//   const headers = (mobo?.headers)||[];
//   const radSupport = (caseItem?.radiatorSupport_mm)||[];
// 
//   const picks = (ACCESSORIES||[]).filter(x=>{
//     if (x.requires === 'ARGB-3pin' && !headers.includes('ARGB-3pin')) return false;
//     if (x.requires === 'RGB-4pin' && !headers.includes('RGB-4pin')) return false;
//     if (x.type === 'AIO' && x.radiator_mm && radSupport.length && !radSupport.includes(x.radiator_mm)) return false;
//     return true;
//   }).map(x=>{
//     let score = 0;
//     if (purpose==='gaming' && ['Fan','AIO','RGB'].includes(x.category)) score += 2;
//     if (purpose==='editing' && ['Storage','Cooling'].includes(x.category)) score += 2;
//     if (purpose==='streaming' && ['Storage','RGB','Audio'].includes(x.category)) score += 2;
//     return { ...x, rank: score };
//   }).sort((a,b)=> b.rank - a.rank);
// 
//   res.json({ ok:true, picks });
// });
// 
// 
// // --- Parts Cache Refresh ---
// // Admin-protected by ADMIN_TOKEN env; if not set, allow local (dev) only.
// app.post('/api/refreshParts', async (req,res)=>{
//   const token = req.headers['x-admin-token'] || req.query.token || null;
//   if (process.env.ADMIN_TOKEN && token !== process.env.ADMIN_TOKEN){
//     return res.status(401).json({ ok:false, error:'Unauthorized' });
//   }
//   try{
//     // Build list of distinct IDs across all categories in current PARTS
//     const ids = [];
//     Object.keys(PARTS||{}).forEach(cat => {
//       (PARTS[cat]||[]).forEach(p => ids.push({ id: p.id, __cat: cat }));
//     });
// 
//     // Ask adapters for prices per retailer (reuse existing retailer list)
//     // We compute a simple live score: (perf_score || p.score) / price × availability_bonus
//     const categories = {};
//     for (const cat of Object.keys(PARTS||{})){
//       categories[cat] = [];
//       for (const p of (PARTS[cat]||[])){
//         const partsArr = [{ id: p.id }];
//         const names = ['Amazon','Newegg','MicroCenter','B&H','ASUS','MSI','Gigabyte','EVGA','Dell'];
//         const quotes = [];
//         for (const n of names){
//           try { const q = await quoteFromRetailer(n, partsArr); if(q) quotes.push(q); } catch(_){}
//         }
//         quotes.sort((a,b)=> a.total - b.total);
//         const best = quotes[0] || null;
//         // Live score heuristic: prefer existing p.score if present, else baseline 50
//         const perf = (typeof p.score === 'number' ? p.score : 50);
//         const price = best ? (best.total || best.subtotal || p.price || 0) : (p.price || 0);
//         const availBonus = best ? 1.05 : 0.9; // if we can price it, it is likely available
//         const liveScore = price ? Math.round((perf / price) * 100 * availBonus) : perf;
//         categories[cat].push({ id: p.id, price, score: liveScore, retailer: best?best.retailer:null, total: best?best.total:null, ts: Date.now() });
//       }
//     }
//     PARTS_CACHE = { lastRefreshed: new Date().toISOString(), categories };
//     writePartsCache(PARTS_CACHE);
//     // Update integrity marker
//     try{
//       const integPath = path.join(__dirname, 'integrity_report.json');
//       const integ = JSON.parse(fs.readFileSync(integPath,'utf-8'));
//       integ.parts_cache_last_refreshed = PARTS_CACHE.lastRefreshed;
//       fs.writeFileSync(integPath, JSON.stringify(integ,null,2));
//     }catch(_){}
//     res.json({ ok:true, lastRefreshed: PARTS_CACHE.lastRefreshed });
//   }catch(e){
//     res.status(500).json({ ok:false, error: e.message });
//   }
// });
// 
// app.get('/api/partsCache', (req,res)=>{
//   res.json(PARTS_CACHE);
// });
// 
// app.get('/api/status', (req,res)=>{
//   res.json({
//     ok: true,
//     lastIntegrity: (INTEGRITY.lastVerified || INTEGRITY.timestamp || null),
//     partsCacheLastRefreshed: PARTS_CACHE.lastRefreshed || null
//   });
// });
// 
// // === Analytics: sessions, live count (SSE), affiliate redirect ===
// const METRICS_FP = path.join(DATA_DIR, 'metrics.json');
// const CLICKS_FP = path.join(DATA_DIR, 'affiliate_clicks.json');
// 
// function readJSONSafe(fp, fallback){
//   try{ return JSON.parse(fs.readFileSync(fp,'utf-8')); } catch(e){ return fallback; }
// }
// function writeJSONSafe(fp, obj){
//   fs.writeFileSync(fp, JSON.stringify(obj, null, 2));
// }
// 
// // Basic session via cookie
// function getOrSetVisitorId(req, res){
//   let vid = req.cookies && req.cookies.vid;
//   if(!vid){
//     vid = Math.random().toString(36).slice(2) + Date.now().toString(36);
//     res.cookie('vid', vid, { httpOnly:false, sameSite:'Lax', maxAge: 1000*60*60*24*365 });
//   }
//   return vid;
// }
// 
// // Track pageview/ping
// app.post('/api/ping', (req,res)=>{
//   const metrics = readJSONSafe(METRICS_FP, { pageviews:0, sessions:{} });
//   const vid = getOrSetVisitorId(req, res);
//   const now = Date.now();
//   metrics.pageviews = (metrics.pageviews||0) + (req.body && req.body.first ? 1 : 0);
//   metrics.sessions[vid] = { lastSeen: now, ua: req.headers['user-agent']||'', ip: req.ip||'' };
//   writeJSONSafe(METRICS_FP, metrics);
//   res.json({ ok:true });
// });
// 
// // SSE live count
// app.get('/api/metrics/live', (req,res)=>{
//   res.setHeader('Content-Type', 'text/event-stream');
//   res.setHeader('Cache-Control', 'no-cache');
//   res.setHeader('Connection', 'keep-alive');
//   res.flushHeaders?.();
// 
//   const send = ()=>{
//     const metrics = readJSONSafe(METRICS_FP, { pageviews:0, sessions:{} });
//     const now = Date.now();
//     // active if seen within 60s
//     const active = Object.values(metrics.sessions||{}).filter(s=> now - (s.lastSeen||0) < 60000).length;
//     res.write(`data: ${JSON.stringify({ active })}\n\n`);
//   };
//   const timer = setInterval(send, 5000);
//   send();
//   req.on('close', ()=> clearInterval(timer));
// });
// 
// // Affiliate redirect: logs click and redirects to affiliate URL
// // usage: /out?retailer=Amazon&partId=cpu123&url=https%3A%2F%2Famazon.com%2F... (encoded)
// // server can append affiliate tag based on retailer env vars
// function appendAffiliateParams(retailer, rawUrl){
//   try{
//     const u = new URL(rawUrl);
//     switch(retailer){
//       case 'Amazon':
//         if(process.env.AMAZON_PARTNER_TAG){ u.searchParams.set('tag', process.env.AMAZON_PARTNER_TAG); }
//         break;
//       case 'Newegg':
//         // Example: Newegg affiliate uses 'cm_sp' || network params; allow generic param
//         if(process.env.NEWEGG_AFF){ u.searchParams.set('aff', process.env.NEWEGG_AFF); }
//         break;
//       case 'B&H':
//       case 'B&H Photo':
//       case 'B&H Photo Video':
//         if(process.env.BH_AFF){ u.searchParams.set('BI', process.env.BH_AFF); } // B&H uses BI (affiliate id)
//         break;
//       case 'ASUS':
//         if(process.env.ASUS_AFF){ u.searchParams.set('affid', process.env.ASUS_AFF); }
//         break;
//       case 'EVGA':
//         if(process.env.EVGA_AFF){ u.searchParams.set('aff', process.env.EVGA_AFF); }
//         break;
//       case 'Dell':
//         if(process.env.DELL_AFF){ u.searchParams.set('~ck', process.env.DELL_AFF); }
//         break;
//       default:
//         // Generic networks
//         if(process.env.CJ_PID){ u.searchParams.set('cjevent', process.env.CJ_PID); }
//         if(process.env.IMPACT_CAMPAIGN){ u.searchParams.set('irclickid', process.env.IMPACT_CAMPAIGN); }
//         break;
//     }
//     return u.toString();
//   }catch(e){
//     return rawUrl;
//   }
// }
//         break;
//       case 'B&H':
//         // TODO: add affiliate params if applicable
//         break;
//       case 'Newegg':
//         // TODO: add affiliate params if applicable
//         break;
//       // Add more retailers as needed
//     }
//     return u.toString();
//   }catch(e){
//     return rawUrl;
//   }
// }
// 
// app.get('/out', (req,res)=>{
//   const retailer = req.query.retailer || 'Unknown';
//   const partId = req.query.partId || null;
//   const buildId = req.query.buildId || null;
//   const dest = req.query.url || '';
//   const vid = getOrSetVisitorId(req, res);
//   const finalUrl = appendAffiliateParams(retailer, dest);
// 
//   // log click
//   const store = readJSONSafe(CLICKS_FP, { clicks:[] });
//   store.clicks.push({ ts: new Date().toISOString(), retailer, partId, buildId, vid, finalUrl });
//   // keep file manageable
//   if (store.clicks.length > 50000) store.clicks = store.clicks.slice(-20000);
//   writeJSONSafe(CLICKS_FP, store);
// 
//   res.redirect(finalUrl || '/');
// });
// 
// // Metrics summary for admin
// app.get('/api/metrics/summary', (req,res)=>{
//   const metrics = readJSONSafe(METRICS_FP, { pageviews:0, sessions:{} });
//   const clicks = readJSONSafe(CLICKS_FP, { clicks:[] }).clicks || [];
//   const byRetailer = {};
//   for (const c of clicks){
//     byRetailer[c.retailer] = (byRetailer[c.retailer]||0) + 1;
//   }
//   const now = Date.now();
//   const active = Object.values(metrics.sessions||{}).filter(s=> now - (s.lastSeen||0) < 60000).length;
//   res.json({ ok:true, pageviews: metrics.pageviews||0, active, clicksTotal: clicks.length, clicksByRetailer: byRetailer });
// });
// 
// // Recent clicks
// app.get('/api/metrics/recent', (req,res)=>{
//   const clicks = readJSONSafe(CLICKS_FP, { clicks:[] }).clicks || [];
//   res.json({ ok:true, clicks: clicks.slice(-200).reverse() });
// });
// 
// // === Payouts import & summary ===
// const PAYOUTS_FP = path.join(DATA_DIR, 'payouts.json');
// 
// function readPayouts(){ try{ return JSON.parse(fs.readFileSync(PAYOUTS_FP,'utf-8')); } catch(e){ return { rows: [] }; } }
// function writePayouts(obj){ fs.writeFileSync(PAYOUTS_FP, JSON.stringify(obj, null, 2)); }
// 
// // Accept CSV || JSON in body; requires admin token
// app.post('/api/payouts/import', express.text({ type: ['text/*','application/csv','application/json'] }), (req,res)=>{
//   const token = req.headers['x-admin-token'] || req.query.token || null;
//   if (process.env.ADMIN_TOKEN && token !== process.env.ADMIN_TOKEN){
//     return res.status(401).json({ ok:false, error:'Unauthorized' });
//   }
//   try{
//     const body = req.body || '';
//     let rows = [];
//     if ((req.headers['content-type']||'').includes('application/json')){
//       const data = JSON.parse(body);
//       rows = Array.isArray(data) ? data : (data.rows||[]);
//     } else {
//       // CSV parse (very simple: date,retailer,amount,currency,notes)
//       rows = body.split(/\r?\n/).filter(Boolean).slice(1).map(line=>{
//         const [date, retailer, amount, currency, notes] = line.split(',');
//         const amt = parseFloat(amount||'0');
//         return { date, retailer, amount: isNaN(amt)?0:amt, currency: currency||'USD', notes: (notes||'').trim() };
//       });
//     }
//     const store = readPayouts();
//     store.rows = (store.rows||[]).concat(rows.map(r=> ({ ...r, ts: new Date().toISOString() })));
//     writePayouts(store);
//     res.json({ ok:true, inserted: rows.length, total: store.rows.length });
//   }catch(e){
//     res.status(400).json({ ok:false, error: e.message });
//   }
// });
// 
// app.get('/api/payouts/summary', (req,res)=>{
//   const store = readPayouts();
//   const byRetailer = {};
//   let total = 0;
//   for (const r of (store.rows||[])){
//     byRetailer[r.retailer] = (byRetailer[r.retailer]||0) + (r.amount||0);
//     total += (r.amount||0);
//   }
//   res.json({ ok:true, total, byRetailer, currency: 'USD', count: (store.rows||[]).length });
// });
// 
// // EPC & conversion metrics
// app.get('/api/metrics/epc', (req,res)=>{
//   const clicks = readJSONSafe(CLICKS_FP, { clicks:[] }).clicks || [];
//   const payouts = readJSONSafe(path.join(DATA_DIR, 'payouts.json'), { rows:[] }).rows || [];
//   const clicksByRetailer = {};
//   clicks.forEach(c=> clicksByRetailer[c.retailer] = (clicksByRetailer[c.retailer]||0) + 1);
//   const payByRetailer = {}; const ordersByRetailer = {};
//   payouts.forEach(r=> {
//     const k = r.retailer || 'Unknown';
//     payByRetailer[k] = (payByRetailer[k]||0) + (r.amount||0);
//     if (r.orders) ordersByRetailer[k] = (ordersByRetailer[k]||0) + (parseInt(r.orders)||0);
//   });
//   const rows = [];
//   const allRetailers = new Set([...Object.keys(clicksByRetailer), ...Object.keys(payByRetailer)]);
//   for (const rt of allRetailers){
//     const c = clicksByRetailer[rt]||0;
//     const p = payByRetailer[rt]||0;
//     const o = ordersByRetailer[rt]||null;
//     const epc = c>0 ? p/c : 0;
//     const cr = (o!=null && c>0) ? (o/c) : null;
//     rows.push({ retailer: rt, clicks: c, payout: p, epc, conversionRate: cr });
//   }
//   rows.sort((a,b)=> (b.payout - a.payout));
//   res.json({ ok:true, rows });
// });
// --- End Legacy server source ---
// ---- END: Imported legacy custom routes ----