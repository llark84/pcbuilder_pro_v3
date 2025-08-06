// public/app.js
(() => {
  const state = {
    build: { cpu:null, mobo:null, ram:null, gpu:null, storage:[], cooler:null, psu:null, case:null },
    items: [],
    totals: { base:0, shipping:0, tax:0, total:0 },
    bestVendor: 'unknown',
    compat: { score: 100, issues: [] },
    beginnerMode: true,
    fetching: { price: false, compat: false }
  };

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  let _netQueue = Promise.resolve();
  const enqueue = (fn) => {
    _netQueue = _netQueue.then(fn).catch(console.error);
    return _netQueue;
  };

  const summaryEl = document.getElementById('summaryBar') || createSummaryBar();
  function createSummaryBar(){
    const el = document.createElement('div');
    el.id = 'summaryBar';
    el.style.position = 'sticky';
    el.style.bottom = '0';
    el.style.left = '0';
    el.style.right = '0';
    el.style.padding = '12px';
    el.style.background = 'rgba(0,0,0,0.85)';
    el.style.color = '#fff';
    el.style.backdropFilter = 'saturate(180%) blur(12px)';
    el.style.zIndex = '999';
    document.body.appendChild(el);
    return el;
  }

  function currency(n){ return Number(n).toFixed(2); }

  async function createShareId(){
    try {
      const r = await fetch('/api/share', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ build: state.build })
      });
      const j = await r.json();
      await (navigator.clipboard?.writeText?.(j.url) ?? Promise.resolve());
      alert(`Share link copied:\n${j.url}`);
    } catch (e) {
      console.error(e);
      alert('Could not create share link. Try again.');
    }
  }

  function renderSummaryBar(){
    const loading = state.fetching.price ? ' (updating...)' : '';
    const firstIssue = state.compat.issues?.[0] ? ` • ${state.compat.issues[0]}` : '';
    summaryEl.innerHTML = `
      <div style="display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;font-family:system-ui,Segoe UI,Arial">
        <div><strong>Total:</strong> $${currency(state.totals.total)}${loading}</div>
        <div>• <strong>Compat:</strong> ${state.compat.score}/100${firstIssue}</div>
        <div>• <strong>Best vendor:</strong> ${state.bestVendor}</div>
        <button id="shareIdBtn" style="padding:6px 10px;border-radius:10px;border:0;cursor:pointer">Get Share ID</button>
      </div>`;
    document.getElementById('shareIdBtn')?.addEventListener('click', createShareId);
    // Also update dump for demo
    const dump = document.getElementById('stateDump');
    if (dump) dump.textContent = JSON.stringify(state, null, 2);
  }

  const fetchPriceAndCompat = () => enqueue(async () => {
    const body = { items: state.items, includeTax: false };
    state.fetching.price = true; renderSummaryBar();
    const [priceRes, compatRes] = await Promise.allSettled([
      fetch('/api/price', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) }),
      fetch('/api/compatibility', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(state.build) }),
    ]);
    state.fetching.price = false;

    if (priceRes.status === 'fulfilled') {
      const price = await priceRes.value.json();
      state.totals = price.totals || state.totals;
      state.bestVendor = price.bestVendor ?? state.bestVendor;
    }
    if (compatRes.status === 'fulfilled') {
      const compat = await compatRes.value.json();
      state.compat = compat || state.compat;
    }
    renderSummaryBar();
  });

  function flattenBuildItems(build){
    return Object.values(build).flat().filter(Boolean).flatMap(x => Array.isArray(x) ? x : [x]);
  }

  function setBuild(partial){
    Object.assign(state.build, partial);
    state.items = flattenBuildItems(state.build);
    fetchPriceAndCompat();
  }

  // Apply a preset by mapping categories into build slots
  function applyPreset(preset){
    const out = { cpu:null, mobo:null, ram:null, gpu:null, storage:[], cooler:null, psu:null, case:null };
    const mapCat = (c) => (c||'').toLowerCase();
    for (const part of (preset?.parts || [])){
      const cat = mapCat(part.category);
      if (cat === 'cpu') out.cpu = part;
      else if (cat === 'gpu') out.gpu = part;
      else if (cat === 'case') out.case = part;
      else if (cat === 'psu' || cat === 'power supply' || cat === 'power-supply') out.psu = part;
      else if (cat === 'cooler') out.cooler = part;
      else if (cat === 'motherboard' || cat === 'mobo') out.mobo = part;
      else if (cat === 'ram' || cat === 'memory') out.ram = part;
      else if (cat === 'storage' || cat === 'ssd' || cat === 'hdd') out.storage.push(part);
    }
    setBuild(out);
  }

  // Example wiring: replace with real UI events later
  window.pbuilder = {
    setCPU: (cpu) => setBuild({ cpu }),
    setGPU: (gpu) => setBuild({ gpu }),
    setCase: (pcase) => setBuild({ case: pcase }),
    setPSU: (psu) => setBuild({ psu }),
    setCooler: (cooler) => setBuild({ cooler }),
    setRAM: (ram) => setBuild({ ram }),
    addStorage: (drive) => setBuild({ storage: [...(state.build.storage||[]), drive] }),
    removeStorageAt: (i) => {
      const arr = [...(state.build.storage||[])];
      arr.splice(i,1);
      setBuild({ storage: arr });
    },
    getState: () => JSON.parse(JSON.stringify(state)),
    applyPreset,
  };

  // Demo buttons
  document.getElementById('loadDemoBtn')?.addEventListener('click', async () => {
    try {
      const r = await fetch('/api/presets');
      const presets = await r.json();
      if (Array.isArray(presets) && presets.length){
        applyPreset(presets[0]);
      } else {
        alert('No presets found.');
      }
    } catch (e){
      console.error(e);
      alert('Failed to load presets.');
    }
  });

  document.getElementById('clearBtn')?.addEventListener('click', () => {
    setBuild({ cpu:null, mobo:null, ram:null, gpu:null, storage:[], cooler:null, psu:null, case:null });
  });

  // Initial render
  renderSummaryBar();
})();


// --- Minimal search UI with vendor filters and badges ---
const main = document.querySelector('main');
const panel = document.createElement('div');
panel.className = 'card';
panel.innerHTML = `
  <h3>Find Parts</h3>
  <div class="row">
    <input id="q" placeholder="Search (e.g., RTX 4080)" style="padding:8px;flex:1;min-width:240px"/>
    <label><input type="checkbox" id="toggleTier1" checked/> Prefer Tier‑1 vendors</label>
    <label><input type="checkbox" id="toggleMarket" /> Include marketplaces</label>
    <button id="searchBtn">Search</button>
  </div>
  <div id="results" style="margin-top:12px"></div>
`;
main?.prepend(panel);

function vendorBadge(v){
  const tier1 = new Set(['Micro Center','B&H Photo','B&H','ASUS','MSI','Gigabyte','EVGA','Dell','Newegg','NVIDIA','Corsair','Samsung']);
  if (tier1.has(v)) return `<span style="padding:2px 6px;border-radius:8px;background:#e6ffe6;border:1px solid #b3ffb3;color:#1a7f1a;margin-left:6px;">Trusted</span>`;
  if (v==='eBay' || v==='Amazon Renewed' || v==='Amazon Marketplace') return `<span style="padding:2px 6px;border-radius:8px;background:#fff4e6;border:1px solid #ffd9b3;color:#9a5b00;margin-left:6px;">Marketplace</span>`;
  return '';
}

function warningBadge(item){
  if (!item.warning) return '';
  return `<div style="margin-top:6px;padding:6px;border-radius:8px;background:#fff4e6;border:1px solid #ffd9b3;color:#9a5b00;font-size:12px;">
    ${item.warning}
  </div>`;
}

function buildRedirect(vendor, id, url){
  const enc = encodeURIComponent(url || '');
  const vv = encodeURIComponent(vendor || '');
  const ii = encodeURIComponent(id || '');
  return `/r/${vv}/${ii}?url=${enc}`;
}

function showDisclosureThenGo(href){
  const key = 'aff_disclosure_ok';
  const ok = localStorage.getItem(key) === '1';
  if (ok) { window.location.href = href; return; }
  const modal = document.createElement('div');
  modal.style.position='fixed'; modal.style.inset='0'; modal.style.background='rgba(0,0,0,0.5)'; modal.style.display='grid'; modal.style.placeItems='center'; modal.style.zIndex='1000';
  modal.innerHTML = `
    <div style="background:#fff;padding:16px;border-radius:12px;max-width:480px;box-shadow:0 10px 30px rgba(0,0,0,0.2)">
      <h3>Quick heads up</h3>
      <p>We may earn a small commission if you buy through this link. It costs you nothing extra and helps keep this site running.</p>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
        <button id="decline" style="padding:8px 12px;border-radius:8px;border:1px solid #ccc;background:#fff">Cancel</button>
        <button id="acceptOnce" style="padding:8px 12px;border-radius:8px;border:1px solid #ccc;background:#f6f6f6">Proceed</button>
        <button id="acceptAlways" style="padding:8px 12px;border-radius:8px;border:0;background:#111;color:#fff">Always allow</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelector('#decline').onclick = ()=> modal.remove();
  modal.querySelector('#acceptOnce').onclick = ()=> { window.location.href = href; modal.remove(); };
  modal.querySelector('#acceptAlways').onclick = ()=> { localStorage.setItem(key,'1'); window.location.href = href; modal.remove(); };
}

async function doSearch(){
  const q = document.getElementById('q').value.trim();
  const includeMarket = document.getElementById('toggleMarket').checked;
  if (!q) return;
  // toggle marketplaces via query vendors list (backend also gated by env)
  const vendors = includeMarket ? [] : ['amazon','newegg','microcenter','bhphoto','asus','msi','gigabyte','evga','dell']; // exclude marketplaces
  const res = await fetch('/api/parts/search', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ query: q, vendors })
  });
  const items = await res.json();
  // simple render
  const out = items.map(it => {
    const vendor = it.price?.vendor || it.vendor || 'Unknown';
    const total = Number(it.price?.total ?? 0).toFixed(2);
    const href = buildRedirect(vendor, it.id || '', it.links?.product || '');
    return `<div class="card" style="margin:8px 0">
      <div class="row" style="justify-content:space-between">
        <div>
          <div><strong>${it.name || 'Unknown'}</strong> ${vendorBadge(vendor)}</div>
          <div style="opacity:0.8">${vendor} • $${total}</div>
          ${warningBadge(it)}
        </div>
        <div><button class="buy" data-href="${href}">Buy</button></div>
      </div>
    </div>`;
  }).join('') || '<div style="opacity:.7">No results.</div>';
  const r = document.getElementById('results');
  r.innerHTML = out;
  r.querySelectorAll('button.buy').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const href = e.currentTarget.getAttribute('data-href');
      showDisclosureThenGo(href);
    });
  });
}

document.getElementById('searchBtn')?.addEventListener('click', doSearch);
document.getElementById('q')?.addEventListener('keydown', (e)=>{ if (e.key==='Enter') doSearch(); });
