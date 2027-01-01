'use strict';
// Alturas del terreno (Terrain Tiles, las mismas de las pendientes). Las usan la vista 3D y las cimas a la vista
const Dem = (() => {
  const fx = (lo, z) => (lo + 180) / 360 * 2 ** z, fy = (la, z) => (1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
  const img = u => new Promise((ok, no) => { const i = new Image(), t = setTimeout(() => no(Error('tarde')), 25000); i.crossOrigin = 'anonymous'; i.onload = () => { clearTimeout(t); ok(i); }; i.onerror = () => { clearTimeout(t); no(Error('tesela')); }; i.src = u; });
  async function load(b, z, step) { // b: [sur, oeste, norte, este]
    const x0 = Math.floor(fx(b[1], z)), x1 = Math.floor(fx(b[3], z)), y0 = Math.floor(fy(b[2], z)), y1 = Math.floor(fy(b[0], z)), nx = x1 - x0 + 1, ny = y1 - y0 + 1, W = nx * 256, H = ny * 256, h = new Float32Array(W * H).fill(NaN); let bad = 0, n = 0; const jobs = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]);
    const run = async () => { for (let j; (j = jobs.pop());) { const [x, y] = j; try { const i = await img(demUrl(z, x, y)), c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, 256, 256).data; for (let r = 0; r < 256; r++) for (let q = 0; q < 256; q++) { const k = (r * 256 + q) * 4; h[((y - y0) * 256 + r) * W + (x - x0) * 256 + q] = d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768; } } catch { bad++; } n++; if (step) step(n / (nx * ny)); } };
    await Promise.all([run(), run(), run(), run()]); if (bad * 2 > nx * ny || bad && nx * ny < 3) throw Error('alturas');
    const at = (la, lo) => { const u = Math.max(0, Math.min(W - 1.001, (fx(lo, z) - x0) * 256 - .5)), v = Math.max(0, Math.min(H - 1.001, (fy(la, z) - y0) * 256 - .5)), i = Math.floor(u), j = Math.floor(v), a = u - i, c = v - j, p = h[j * W + i], q = h[j * W + i + 1], r = h[(j + 1) * W + i], s = h[(j + 1) * W + i + 1], e = (p * (1 - a) + q * a) * (1 - c) + (r * (1 - a) + s * a) * c; return e === e ? e : p === p ? p : 0; };
    return { at, z, bad };
  }
  return { load, img, fx, fy };
})();
