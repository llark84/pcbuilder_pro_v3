// lib/compatibility.js
const rules = [
  (b) => {
    const need = ((b.gpu?.specs?.tdp ?? 0) * 1.5) || 0;
    const have = b.psu?.specs?.wattage ?? 0;
    const ok = (have || 0) >= Math.max(need, 650);
    return { ok, msg: ok ? '' : `PSU wattage too low (need ~${Math.ceil(Math.max(need, 650))}W)`, weight: 3 };
  },
  (b) => {
    const gpuLen = b.gpu?.specs?.length_mm ?? 0;
    const caseMax = b.case?.specs?.gpu_max_length_mm ?? 0;
    const ok = !gpuLen || !caseMax ? true : gpuLen <= caseMax;
    return { ok, msg: ok ? '' : 'GPU too long for case', weight: 2 };
  },
  (b) => {
    const cooler = b.cooler?.specs?.height_mm ?? 0;
    const caseMax = b.case?.specs?.cooler_max_height_mm ?? 0;
    const ok = !cooler || !caseMax ? true : cooler <= caseMax;
    return { ok, msg: ok ? '' : 'Cooler too tall for case', weight: 2 };
  },
  (b) => {
    const lanes = b.mobo?.specs?.pcie_primary_lanes ?? 16;
    const gpuReq = b.gpu ? 16 : 0;
    const ok = (lanes || 0) >= gpuReq;
    return { ok, msg: ok ? '' : 'PCIe lanes insufficient for GPU', weight: 1 };
  },
];

export const scoreBuild = (build = {}) => {
  const results = rules.map((r) => r(build));
  const max = results.reduce((s, r) => s + r.weight, 0);
  const got = results.reduce((s, r) => s + (r.ok ? r.weight : 0), 0);
  const score = max ? Math.round((got / max) * 100) : 100;
  const issues = results.filter(r => !r.ok).map(r => r.msg).filter(Boolean);
  return { score, issues };
};
