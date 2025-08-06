/* global React, ReactDOM */
const { useState, useEffect } = React;


function encodeBuildToQuery(build){
  try { return btoa(unescape(encodeURIComponent(JSON.stringify(build)))); } catch(e){ return ''; }
}
function decodeBuildFromQuery(param){
  try { return JSON.parse(decodeURIComponent(escape(atob(param)))); } catch(e){ return null; }
}
function downloadJSON(filename, data){
  const blob = new Blob([JSON.stringify(data,null,2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(()=> URL.revokeObjectURL(url), 500);
}

const API = {
  live: '/api/metrics/live',
  summary: '/api/metrics/summary',
  recent: '/api/metrics/recent',
  priceMulti: '/api/priceQuoteMulti',
  parts: '/api/parts',
  presets: '/api/presets',
  accessories: '/api/accessories',
  integrity: '/api/integrity',
  compat: '/api/compatibility',
  price: '/api/priceQuote'
};


function useHeartbeat(){
  React.useEffect(()=>{
    let first = true;
    const tick = ()=> fetch('/api/ping', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ first })}).finally(()=> { first=false; });
    tick();
    const t = setInterval(tick, 15000);
    return ()=> clearInterval(t);
  },[]);
}

function useFetch(url) {
  const [data,setData] = useState(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState(null);
  useEffect(()=>{
    let ok = true;
    fetch(url).then(r=>r.json()).then(d=>{ if(ok){ setData(d); setLoading(false);} }).catch(e=>{ setError(e); setLoading(false);});
    return ()=>{ ok=false; };
  },[url]);
  return { data, loading, error };
}

function Badge({ children }) {
  return <span className="px-2 py-1 rounded bg-gray-100 text-gray-800 border text-xs">{children}</span>
}

function Section({ title, children, right }){
  return (
    <div className="border rounded-xl p-4 mb-4 bg-white shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </div>
  );
}

function BeginnerToggle({ value, onChange }){
  return (
    <div className="flex items-center gap-2">
      <input id="beg" type="checkbox" checked={value} onChange={e=>onChange(e.target.checked)} />
      <label htmlFor="beg" className="text-sm">Beginner Mode (simple choices)</label>
    </div>
  );
}

function GuidedWizard({ onSuggest, defaultBudget=1200 }){
  const [purpose,setPurpose]=useState('gaming');
  const [budget,setBudget]=useState(defaultBudget);
  const [size,setSize]=useState('itx');
  const [futureproof,setFuture]=useState('medium');
  const [silence,setSilence]=useState('balanced');
  return (
    <Section title="Guided Build Wizard" right={<Badge>Trust‑First</Badge>}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="text-sm">Purpose</label>
          <select className="w-full border p-2 rounded" value={purpose} onChange={e=>setPurpose(e.target.value)}>
            <option value="gaming">Gaming</option>
            <option value="editing">Video Editing</option>
            <option value="streaming">Streaming</option>
            <option value="office">Office / School</option>
          </select>
        </div>
        <div>
          <label className="text-sm">Budget (USD)</label>
          <input type="number" className="w-full border p-2 rounded" value={budget} onChange={e=>setBudget(parseInt(e.target.value||'0',10))}/>
        </div>
        <div>
          <label className="text-sm">Size</label>
          <select className="w-full border p-2 rounded" value={size} onChange={e=>setSize(e.target.value)}>
            <option value="itx">Small (ITX)</option>
            <option value="matx">Medium (mATX)</option>
            <option value="atx">Large (ATX)</option>
          </select>
        </div>
        <div>
          <label className="text-sm">Future‑proof</label>
          <select className="w-full border p-2 rounded" value={futureproof} onChange={e=>setFuture(e.target.value)}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </div>
        <div>
          <label className="text-sm">Noise Preference</label>
          <select className="w-full border p-2 rounded" value={silence} onChange={e=>setSilence(e.target.value)}>
            <option value="quiet">Quiet</option>
            <option value="balanced">Balanced</option>
            <option value="performance">Performance</option>
          </select>
        </div>
      </div>
      <div className="mt-3">
        <button className="px-4 py-2 rounded bg-black text-white" onClick={()=> onSuggest({ purpose, budget, size, futureproof, silence })}>Suggest My Build</button>
      </div>
    </Section>
  );
}


function CompatibilityCard({ result, onOverride }){
  if(!result) return null;
  const { score, issues=[], overrideAccepted, confidence } = result;
  const color = score>=90 ? 'text-green-700' : score>=75 ? 'text-yellow-700' : 'text-red-700';
  const grouped = issues.reduce((acc,i)=>{ (acc[i.category]=acc[i.category]||[]).push(i); return acc; }, {});
  const sevColor = (s)=> s==='error' ? 'bg-red-100 text-red-800' : s==='warn' ? 'bg-yellow-100 text-yellow-800' : 'bg-gray-100 text-gray-800';

  return (
    <Section title="Compatibility">
      <div className={`text-2xl font-bold ${color}`}>Score: {score}% {overrideAccepted ? <Badge>Manual override</Badge> : null}</div>
      <div className="text-sm mt-1">Confidence: <Badge>{confidence||'Unknown'}</Badge></div>
      {issues.length>0 ? (
        <div className="mt-3 space-y-2">
          {Object.entries(grouped).map(([cat,arr])=> (
            <div key={cat} className="border rounded p-2">
              <div className="font-semibold mb-1">{cat}</div>
              <ul className="text-sm">
                {arr.map((i,idx)=> <li key={idx} className="flex items-center gap-2 mb-1"><span className={`px-2 py-0.5 rounded ${sevColor(i.severity)}`}>{i.severity}</span> {i.msg}</li>)}
              </ul>
            </div>
          ))}
        </div>
      ) : <div className="text-sm mt-2">No issues detected.</div>}
      {issues.some(i=>i.severity!=='info') && (
        <div className="mt-2">
          <button className="px-3 py-2 border rounded" onClick={onOverride}>I understand — accept & continue</button>
        </div>
      )}
    </Section>
  );
}


function PriceQuotes({ parts, build }){
  const [quotes,setQuotes] = useState(null);
  const [loading,setLoading] = useState(false);

  const [shareReady,setShareReady] = React.useState(false);
  React.useEffect(()=>{
    (async ()=>{
      if(!build) return;
      try{
        const r = await fetch('/api/builds',{ method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ build })});
        const d = await r.json();
        window.__shareId = d.id;
        setShareReady(true);
      }catch(_){}
    })();
  }, [JSON.stringify(build)]);

  useEffect(()=>{
    if(!parts || parts.length===0) return;
    setLoading(true);
    fetch(API.priceMulti || API.price, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ parts })})
      .then(r=>r.json()).then(d=>{ setQuotes(d); setLoading(false);}).catch(()=> setLoading(false));
  },[JSON.stringify(parts)]);
  if(loading) return <Section title="Prices"><div>Fetching live prices…</div></Section>;
  if(!quotes) return null;
  
return (
    <Section title="Best Price Options">
      <div className="text-sm mb-2">We check multiple retailers and show the best total.</div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(quotes.quotes||[]).map((q,idx)=>(
          <div key={idx} className="border rounded p-3">
            <div className="font-semibold">{q.retailer}</div>
            <div className="text-xl">${q.total}</div>
            <a href={`/out?retailer=${encodeURIComponent(q.retailer)}&buildId=${encodeURIComponent(window.__shareId||'')}&url=${encodeURIComponent(q.url||'#')}`} className="text-blue-600 text-sm">Buy</a>
          </div>
        ))}
      </div>
      <div className="mt-2 text-sm">Best now: <b>{quotes.best.retailer}</b> — <b>${quotes.best.total}</b></div>
    </Section>
  );

}


function BuildReview({ build, partsIndex, onCompatResult }){
  const selected = Object.entries(build||{}).map(([k,id])=> ({ k, part: partsIndex[k]?.find(p=>p.id===id) })).filter(x=>x.part);
  const partList = selected.map(s=> ({ id: s.part.id, price: s.part.price||0 }));
  const [result,setResult]=useState(null);
  const [rationale,setRationale]=useState({});
  const [email,setEmail]=useState('');
  const [alertMsg,setAlertMsg]=useState('');

  // Try to load rationale by resuggesting server-side if not present
  useEffect(()=>{
    fetch('/api/compatibility', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ build })})
      .then(r=>r.json()).then(d=>{ setResult(d); onCompatResult && onCompatResult(d); });
    // fetch a suggestion just to get rationale mapping for parts (cheap workaround)
    fetch('/api/suggest', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({})})
      .then(r=>r.json()).then(d=>{ setRationale(d.rationale||{}); }).catch(()=>{});
  },[JSON.stringify(build)]);

  const handleOverride = ()=>{
    fetch('/api/compatibility', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ build, manualOverride:true })})
      .then(r=>r.json()).then(d=>{ setResult(d); onCompatResult && onCompatResult(d); });
  };

  const copyShare = ()=>{
    const q = encodeBuildToQuery(build);
    const share = `${location.origin}${location.pathname}?build=${q}`;
    navigator.clipboard.writeText(share).then(()=> alert('Share link copied!')).catch(()=> prompt('Copy this link:', share));
  };

  const downloadPDF = ()=>{
    // Simple printable view; user can "Save as PDF" in browser
    const w = window.open('', '_blank');
    w.document.write('<html><head><title>PC Build</title></head><body>');
    w.document.write('<h2>PC Builder Pro v3 – Your Build</h2>');
    w.document.write('<ul>');
    selected.forEach(s=> w.document.write(`<li><b>${s.k.toUpperCase()}</b>: ${s.part.brand} ${s.part.model} — $${s.part.price||0}</li>`));
    w.document.write('</ul>');
    w.document.write(`<p>Compatibility Score: ${result?result.score:'n/a'}%</p>`);
    w.document.write('</body></html>');
    w.document.close();
    w.focus();
    w.print();
  };

  const subscribeAlert = ()=>{
    setAlertMsg('');
    fetch('/api/alerts/subscribe', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email, parts: partList })})
      .then(r=> r.json()).then(d=>{
        if(d.ok) setAlertMsg('Subscribed to price alerts!');
        else setAlertMsg(d.error||'Failed to subscribe');
      }).catch(()=> setAlertMsg('Failed to subscribe'));
  };

  return (
    <>
      <Section title="Your Build" right={
        <div className="flex items-center gap-2">
          <button className="px-3 py-2 border rounded" onClick={copyShare}>Copy Share Link</button>
          <button className="px-3 py-2 border rounded" onClick={async ()=>{ if(!build) return; const r=await fetch('/api/builds',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({build})}); const d=await r.json(); const link=`${location.origin}${location.pathname}?s=${d.id}`; try{ await navigator.clipboard.writeText(link);}catch(e){} alert('Short share link copied!'); }}>Get Share ID</button>
          <button className="px-3 py-2 border rounded" onClick={()=> downloadJSON('pc_build.json', build)}>Download JSON</button>
          <button className="px-3 py-2 border rounded" onClick={downloadPDF}>Export PDF</button>
          <button className="px-3 py-2 border rounded" onClick={()=>window.open('/api/validateData','_blank')}>Open Data Completeness</button>
        </div>
      }>
        <ul className="text-sm">
          {selected.map((s,idx)=>(
            <li key={idx} className="py-1" title={(rationale[s.k]||'').toString()}>
              <b className="uppercase">{s.k}</b>: {s.part.brand} {s.part.model} — ${s.part.price||0}
              <span className="ml-2 text-gray-600">ⓘ</span>
            </li>
          ))}
        </ul>
      </Section>
      <CompatibilityCard result={result} onOverride={handleOverride} />
      <PriceQuotes parts={partList} build={build} />
      <Section title="Price Alerts">
        <div className="flex items-center gap-2">
          <input className="border p-2 rounded w-full" placeholder="your@email"
                 value={email} onChange={e=>setEmail(e.target.value)} />
          <button className="px-3 py-2 border rounded" onClick={subscribeAlert}>Subscribe</button>
        </div>
        {alertMsg && <div className="text-sm mt-2">{alertMsg}</div>}
      </Section>
    </>
  );
}
}


function SummaryBar({ build }){
  const [data,setData] = React.useState(null);
  React.useEffect(()=>{
    if(!build) return setData(null);
    fetch('/api/summary', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ build })})
      .then(r=>r.json()).then(setData).catch(()=> setData(null));
  }, [JSON.stringify(build)]);
  if(!data||!data.ok) return null;
  const d = data.digest || {};
  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 max-w-3xl w-[calc(100%-1.5rem)] md:w-auto z-50">
      <div className="bg-white dark:bg-gray-900 border rounded-xl shadow-lg px-4 py-3 flex items-center justify-between gap-3">
        <div className="text-sm"><b>Score:</b> {d.score}% <span className="ml-2"><b>Confidence:</b> {d.confidence}</span></div>
        <div className="text-sm"><b>Best:</b> {d.bestRetailer? `${d.bestRetailer} $${d.bestTotal}` : '—'}</div>
        <div className="text-xs text-gray-600">{(d.highlights||[]).join(' • ')}</div>
      </div>
    </div>
  );
}


function Pill({ ok, label }){
  const cls = ok ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800';
  return <span className={`px-2 py-1 rounded text-xs ${cls}`}>{label}</span>;
}

function CaseFitPanel({ build }){
  const [data,setData] = React.useState(null);
  React.useEffect(()=>{
    if(!build) return setData(null);
    fetch('/api/summary', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ build })})
      .then(r=>r.json()).then(setData).catch(()=> setData(null));
  }, [JSON.stringify(build)]);
  if(!data||!data.ok) return null;
  const fit = data.fit || {};
  return (
    <Section title="Case Fit">
      <div className="flex flex-wrap gap-2">
        <Pill ok={fit.gpu_fit!==false} label="GPU length" />
        <Pill ok={fit.cooler_fit!==false} label="Cooler height" />
        <Pill ok={fit.mobo_fit!==false} label="Mobo form factor" />
        <Pill ok={fit.power_ok!==false} label="PSU headroom" />
      </div>
    </Section>
  );
}

function ExpertDrawer({ build }){
  const [open,setOpen]=React.useState(false);
  const [report,setReport]=React.useState(null);
  const toggle=()=>{
    const next=!open; setOpen(next);
    if(next && !report && build){
      fetch('/api/expertReport', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ build })})
        .then(r=>r.json()).then(setReport).catch(()=>{});
    }
  };
  const grouped = (report && report.ok && report.compat) ? (report.compat.issues||[]).reduce((a,i)=>{ (a[i.category]=a[i.category]||[]).push(i); return a; },{}) : {};
  return (
    <div className="mb-4">
      <button className="px-3 py-2 border rounded" onClick={toggle}>{open?'Hide':'Expert details'}</button>
      {open && (
        <div className="mt-3 border rounded-xl p-3 bg-white dark:bg-gray-900">
          {Object.keys(grouped).length===0 ? <div className="text-sm">No issues.</div> :
            Object.entries(grouped).map(([cat,arr])=>(
              <div key={cat} className="mb-3">
                <div className="font-semibold mb-1">{cat}</div>
                <ul className="text-sm list-disc ml-5">
                  {arr.map((i,idx)=>(<li key={idx}><b>{i.severity}:</b> {i.msg}</li>))}
                </ul>
              </div>
            ))
          }
        </div>
      )}
    </div>
  );
}


function LiveCounter(){
  const [active,setActive]=React.useState(0);
  React.useEffect(()=>{
    const es = new EventSource(API.live);
    es.onmessage = (e)=>{
      try { const d = JSON.parse(e.data); setActive(d.active||0); } catch(_){}
    };
    return ()=> es.close();
  },[]);
  return <Badge>Live: {active}</Badge>;
}


function PayoutsPanel(){
  const [summary,setSummary]=React.useState(null);
  const [token,setToken]=React.useState(localStorage.getItem('ADMIN_TOKEN')||'');
  const [status,setStatus]=React.useState('');

  const load=()=> fetch('/api/payouts/summary').then(r=>r.json()).then(setSummary);
  React.useEffect(()=>{ load(); },[]);

  const upload=(e)=>{
    const file=e.target.files[0]; if(!file) return;
    const reader=new FileReader();
    reader.onload=async () => {
      try{
        const body = reader.result;
        const ct = file.type.includes('json') ? 'application/json' : 'text/csv';
        const r = await fetch('/api/payouts/import', { method:'POST', headers:{ 'Content-Type': ct, 'x-admin-token': token }, body });
        const d = await r.json();
        if(d.ok){ setStatus(`Imported ${d.inserted} rows`); load(); } else { setStatus(d.error||'Import failed'); }
      }catch(_){ setStatus('Import failed'); }
    };
    reader.readAsText(file);
  };

  return (
    <div className="mt-3 border rounded-xl p-3 bg-white dark:bg-gray-900">
      <div className="text-sm font-semibold mb-2">Payouts</div>
      <div className="text-xs mb-2">
        <input className="border p-1 rounded mr-2" placeholder="Admin token" value={token} onChange={e=>{ setToken(e.target.value); localStorage.setItem('ADMIN_TOKEN', e.target.value); }} />
        <input type="file" onChange={upload} />
      </div>
      {summary && <div className="text-sm">
        <div><b>Total:</b> ${summary.total.toFixed(2)} {summary.currency}</div>
        <div className="mt-1"><b>By retailer:</b> {Object.entries(summary.byRetailer||{}).map(([k,v])=> <span key={k} className="mr-2">{k}: ${v.toFixed(2)}</span>)}</div>
      </div>}
      {status && <div className="text-xs mt-2">{status}</div>}
    </div>
  );
}

function AnalyticsConfig(){
  const [ga,setGa]=React.useState(localStorage.getItem('GA_ID')||'');
  const [pl,setPl]=React.useState(localStorage.getItem('PL_DOMAIN')||'');
  const save=()=>{ localStorage.setItem('GA_ID', ga); localStorage.setItem('PL_DOMAIN', pl); alert('Saved. Reload to apply.'); };
  return (
    <div className="mt-3 border rounded-xl p-3 bg-white dark:bg-gray-900">
      <div className="text-sm font-semibold mb-2">Analytics Config</div>
      <div className="text-xs mb-2">Set GA4 Measurement ID (G-XXXX) and/|| Plausible domain. Stored in your browser only.</div>
      <div className="text-xs flex items-center gap-2">
        <input className="border p-1 rounded" placeholder="GA4 Measurement ID" value={ga} onChange={e=>setGa(e.target.value)} />
        <input className="border p-1 rounded" placeholder="Plausible Domain (example.com)" value={pl} onChange={e=>setPl(e.target.value)} />
        <button className="px-2 py-1 border rounded" onClick={save}>Save</button>
      </div>
    </div>
  );
}


function EPCPanel(){
  const [data,setData]=React.useState(null);
  React.useEffect(()=>{ fetch('/api/metrics/epc').then(r=>r.json()).then(setData); },[]);
  if(!data||!data.ok) return null;
  const rows = data.rows||[];
  const maxPayout = rows.reduce((m,r)=> Math.max(m,r.payout||0), 0) || 1;
  return (
    <div className="mt-3 border rounded-xl p-3 bg-white dark:bg-gray-900">
      <div className="text-sm font-semibold mb-2">Earnings Per Click (EPC) & Conversions</div>
      <div className="text-xs text-gray-600 mb-2">EPC = total payout / clicks (by retailer). Conversion rate is shown when your payout import includes an <code>orders</code> column.</div>
      <div className="space-y-2">
        {rows.map((r,idx)=>(
          <div key={idx}>
            <div className="flex justify-between text-xs"><span>{r.retailer}</span><span>${r.payout.toFixed(2)} • EPC ${r.epc.toFixed(2)}{r.conversionRate!=null?` • CR ${(r.conversionRate*100).toFixed(1)}%`:''}</span></div>
            <div className="w-full h-2 bg-gray-200 rounded">
              <div className="h-2 bg-gray-800 dark:bg-gray-100 rounded" style={{width: `${Math.max(2,(r.payout/maxPayout)*100)}%`}}></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AdminDrawer(){
  const [open,setOpen]=React.useState(false);
  const [summary,setSummary]=React.useState(null);
  const [recent,setRecent]=React.useState(null);
  React.useEffect(()=>{
    const qs = new URLSearchParams(location.search);
    if(qs.get('admin')==='1'){ setOpen(true); }
  },[]);
  const load = ()=>{
    fetch(API.summary).then(r=>r.json()).then(setSummary);
    fetch(API.recent).then(r=>r.json()).then(setRecent);
  };
  return (
    <div className="mb-4">
      <div className="flex items-center gap-2">
        <button className="px-3 py-2 border rounded" onClick={()=>{ setOpen(!open); if(!open) load(); }}>{open?'Hide Admin':'Show Admin'}</button>
        <LiveCounter />
      </div>
      {open && (
        <div className="mt-3 border rounded-xl p-3 bg-white dark:bg-gray-900">
          <div className="text-sm mb-2">
            <button className="px-2 py-1 border rounded" onClick={load}>Refresh</button>
          </div>
          {summary && <div className="text-sm mb-3">
            <div><b>Pageviews:</b> {summary.pageviews}</div>
            <div><b>Active:</b> {summary.active}</div>
            <div><b>Total Clicks:</b> {summary.clicksTotal}</div>
            <div className="mt-1"><b>Clicks by Retailer:</b> {Object.entries(summary.clicksByRetailer||{}).map(([k,v])=> <span key={k} className="mr-2">{k}:{v}</span>)}</div>
          </div>}
          <PayoutsPanel />
          <EPCPanel />
          <AnalyticsConfig />
          {recent && <div>
            <div className="font-semibold mb-1">Recent Clicks</div>
            <div className="overflow-auto max-h-64">
              <table className="text-xs w-full">
                <thead><tr><th className="text-left">Time</th><th className="text-left">Retailer</th><th className="text-left">Part</th><th className="text-left">Build</th><th className="text-left">Visitor</th></tr></thead>
                <tbody>
                  {(recent.clicks||[]).map((c,idx)=> (
                    <tr key={idx}><td>{c.ts}</td><td>{c.retailer}</td><td>{c.partId||''}</td><td>{c.buildId||''}</td><td className="truncate">{c.vid.slice(0,8)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>}
          <div className="text-xs text-gray-500 mt-2">Note: Conversions/payouts are confirmed in each affiliate network’s dashboard; this panel tracks clicks & sessions.</div>
        </div>
      )}
    </div>
  );
}

function IntegrityBar(){
  const { data } = useFetch(API.integrity);
  if(!data||!data.lastVerified) return null;
  return (
    <div className="text-xs text-gray-600 my-2">
      <Badge>Data verified: {new Date(data.lastVerified).toLocaleDateString()}</Badge>
    </div>
  );
}

function App(){
  useHeartbeat();
  const { data:parts, loading:lp } = useFetch(API.parts);
  const { data:presets } = useFetch(API.presets);
  const [beginner,setBeginner]=useState(true);
  const [build,setBuild] = useState(null);
  useEffect(()=>{ const qs = new URLSearchParams(location.search); const b = qs.get('build'); if(b){ const decoded = decodeBuildFromQuery(b); if(decoded) setBuild(decoded);} },[]);
  const [compat,setCompat] = useState(null);

  if(lp) return <div className="p-4">Loading parts…</div>;
  if(!parts) return <div className="p-4">Could not load parts</div>;

  const partsIndex = parts; // expect shape { cpu:[], gpu:[], ... }

  const handleSuggest = (answers)=>{
    // Pass answers to backend for a suggestion (reuse /api/compatibility || a new endpoint)
    fetch('/api/suggest', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(answers)})
      .then(r=> r.ok ? r.json() : Promise.reject())
      .then(d=> { setBuild(d.build); setBeginner(true); setCompat(d.compatibility); })
      .catch(()=>{
        // fallback client-side: minimal requirement → pick first of each category
        const cat = ['cpu','motherboard','ram','gpu','storage','psu','case','cooler'];
        const first = Object.fromEntries(cat.map(k=> [k, (partsIndex[k]&&partsIndex[k][0]||{}).id ]));
        setBuild(first);
      });
  };

  return (
    <div className="max-w-4xl mx-auto p-4">
      <AdminDrawer />
      <header className="mb-4">
        <h1 className="text-2xl font-bold text-brand">PC Builder Pro v3</h1>
        <IntegrityBar />
      </header>

      <Section title="Mode" right={<BeginnerToggle value={beginner} onChange={setBeginner} />}>
        <div className="text-sm">Switch between **Beginner** (simple picks) and **Expert** (full specs).</div>
      </Section>

      <GuidedWizard onSuggest={handleSuggest} />

      {build ? (<><BuildReview build={build} partsIndex={partsIndex} onCompatResult={setCompat} />
<CaseFitPanel build={build} />
<ExpertDrawer build={build} /><SummaryBar build={build} /></>) : (
        <Section title="Start Building">
          <div className="text-sm">Use the wizard above to get a curated, compatible build in seconds.</div>
        </Section>
      )}
    </div>
  );
}

// Minimal CSS utility classes injection (Tailwind-like subset for Replit demo)
const style = document.createElement('style');
style.innerHTML = `
  .p-4{padding:1rem}.mb-4{margin-bottom:1rem}.mt-2{margin-top:.5rem}.mt-3{margin-top:.75rem}.my-2{margin:.5rem 0}
  .grid{display:grid}.grid-cols-1{grid-template-columns:1fr}.md\\:grid-cols-2{grid-template-columns:repeat(2,1fr)}
  .gap-3{gap:.75rem}.rounded{border-radius:.25rem}.rounded-xl{border-radius:.75rem}.border{border:1px solid #e5e7eb}
  .bg-white{background:#fff}.bg-black{background:#000}.text-white{color:#fff}.text-sm{font-size:.875rem}
  .text-lg{font-size:1.125rem}.text-xl{font-size:1.25rem}.text-2xl{font-size:1.5rem}.font-bold{font-weight:700}.font-semibold{font-weight:600}
  .text-gray-600{color:#4b5563}.text-gray-800{color:#1f2937}.text-green-700{color:#047857}.text-yellow-700{color:#92400e}.text-red-700{color:#b91c1c}
  .px-2{padding-left:.5rem;padding-right:.5rem}.py-1{padding-top:.25rem;padding-bottom:.25rem}.px-3{padding-left:.75rem;padding-right:.75rem}.py-2{padding:.5rem}
  .px-4{padding-left:1rem;padding-right:1rem}.rounded{border-radius:.25rem}.rounded-xl{border-radius:.75rem}.shadow-sm{box-shadow:0 1px 2px rgba(0,0,0,.05)}
  .max-w-4xl{max-width:56rem}.mx-auto{margin-left:auto;margin-right:auto}.w-full{width:100%}
  .flex{display:flex}.items-center{align-items:center}.justify-between{justify-content:space-between}.gap-2{gap:.5rem}
  .list-disc{list-style:disc}.ml-5{margin-left:1.25rem}
`;
document.head.appendChild(style);

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(React.createElement(App));
