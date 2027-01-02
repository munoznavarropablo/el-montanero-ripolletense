'use strict';
// La parte divertida: celebraciones, medallas, la ruta en marcha y los guinos del gallo
const lessMove = matchMedia('(prefers-reduced-motion: reduce)'), calm = { get matches() { return lessMove.matches || !!settings.calm; } }; // lo pide el movil o se apaga en Ajustes
const CROW = ['¡Kikirikí!', 'Hoy huele a monte', '¿Y las botas, limpias o qué?', 'Una más y nos vamos', 'Arriba se come mejor', 'Quien madruga, corona', 'El bocata, siempre en la cima', 'Yo no corro: floto', '¿Has mirado el tiempo?', 'Agua, crema y ganas'];
const anyOf = l => l[Math.floor(Math.random() * l.length)];

// ---- Celebracion ----
function party(title, text, extra = '') {
  dlg(`<div class="party"><div class="rays"></div><img src="mascota.webp" alt=""></div><h2 style="text-align:center">${esc(title)}</h2>${text ? `<p style="text-align:center">${esc(text)}</p>` : ''}${extra}<div class="row"><button class="b go" data-x>¡Vamos!</button></div>`);
  sfx(/cima/i.test(title) ? 'cima' : 'medalla'); confetti(); try { navigator.vibrate([40, 60, 120]); } catch { /* sin vibracion */ }
}
function confetti() {
  if (calm.matches) return; const c = document.createElement('canvas'), g = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight, C = ['#b3241a', '#f0ae35', '#fcf0d2', '#7f8240', '#37528c'];
  c.className = 'conf'; (D.open ? D : document.body).append(c); const P = Array.from({ length: 90 }, () => ({ x: W / 2 + (Math.random() - .5) * 80, y: H * .38, vx: (Math.random() - .5) * 13, vy: -6 - Math.random() * 10, a: Math.random() * 6, w: 6 + Math.random() * 8, c: anyOf(C) })), t0 = performance.now();
  const step = t => { if (!c.isConnected) return; const k = t - t0; if (k > 2600) return c.remove(); g.clearRect(0, 0, W, H); g.globalAlpha = k > 1900 ? Math.max(0, (2600 - k) / 700) : 1; for (const p of P) { p.x += p.vx; p.y += p.vy; p.vy += .42; p.vx *= .985; p.a += .16; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.w / 4, p.w, p.w / 2 * Math.abs(Math.cos(p.a * 1.7)) + 1); g.restore(); } requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// ---- Medallas: salen de lo que ya hay guardado, nada que apuntar ----
const sumOf = (l, k) => l.reduce((a, r) => a + (r.stats[k] || 0), 0);
function medals() {
  const mineR = index.filter(r => r.own), dist = sumOf(mineR, 'dist') / 1000, up = sumOf(mineR, 'up'), top = mineR.reduce((a, r) => Math.max(a, r.stats.max || 0), 0), top2 = cimas.reduce((a, c) => Math.max(a, c.ele || 0), 0), long = mineR.reduce((a, r) => Math.max(a, r.stats.dist / 1000), 0), big = mineR.reduce((a, r) => Math.max(a, r.stats.up), 0), hrs = r => new Date(r.date).getHours();
  const months = new Set(mineR.map(r => new Date(r.date).getMonth())).size, vias = crags.reduce((a, c) => a + c.climbs.filter(v => v.state === 'done').length, 0), rev = index.filter(r => r.stars).length;
  return [['bota', 'Primeras botas', 'Graba tu primera ruta', mineR.length, 1], ['diez', 'Suela gastada', 'Graba 10 rutas', mineR.length, 10], ['cincuenta', 'Gallo viejo', 'Graba 50 rutas', mineR.length, 50],
    ['km50', 'Calentando', 'Suma 50 km', dist, 50, 'km'], ['km250', 'Piernas de acero', 'Suma 250 km', dist, 250, 'km'], ['km1000', 'Mil kilómetros', 'Suma 1.000 km', dist, 1000, 'km'],
    ['up1', 'Cuesta arriba', '1.000 m de subida en un día', big, 1000, 'm'], ['ever', 'Un Everest', 'Suma 8.849 m de subida', up, 8849, 'm'], ['largo', 'Hasta la noche', '30 km en una salida', long, 30, 'km'],
    ['cima1', 'Primera cima', 'Sube una cima', cimas.length, 1], ['cima10', 'Coleccionista', 'Sube 10 cimas distintas', cimas.length, 10], ['cima50', 'Rey del corral', 'Sube 50 cimas distintas', cimas.length, 50], ['dosmil', 'Aire fino', 'Pasa de 2.000 m', Math.max(top, top2), 2000, 'm'], ['tresmil', 'Tres mil', 'Pasa de 3.000 m', Math.max(top, top2), 3000, 'm'],
    ['alba', 'Quien madruga', 'Empieza antes de las 7', mineR.filter(r => hrs(r) >= 3 && hrs(r) < 7).length, 1], ['noche', 'Frontal puesto', 'Empieza después de las 20', mineR.filter(r => hrs(r) >= 20).length, 1], ['anual', 'Las cuatro estaciones', 'Sal en 12 meses distintos', months, 12],
    ['fer1', 'Al cable', 'Haz tu primera vía ferrata', ferr.filter(f => f.done.length).length, 1], ['fer10', 'Hombre araña', 'Haz 10 ferratas distintas', ferr.filter(f => f.done.length).length, 10], ['ferk5', 'Brazos de hierro', 'Haz una ferrata K5', Math.max(0, ...ferr.filter(f => f.done.length).map(f => Math.floor(kOf(baseF(f.id) || f)))), 5],
    ['vias', 'Magnesio', 'Encadena 10 vías o bloques', vias, 10], ['v7a', 'Séptimo grado', 'Encadena un 7a', Math.max(0, ...crags.flatMap(c => c.climbs.filter(v => v.state === 'done' && v.kind !== 'Bloque' && !c.boulder).map(v => grank(v.grade) || 0))), 70], ['vias50', 'Manos de lija', 'Encadena 50 vías o bloques', vias, 50], ['plast', 'Rata de rocódromo', 'Apunta 10 sesiones de rocódromo', gym.length, 10], ['ojo', 'Buen consejo', 'Valora 5 rutas', rev, 5]].map(([id, name, how, v, goal, u]) => ({ id, name, how, v, goal, u: u || '', ok: v >= goal }));
}
const medalIcon = m => `<i class="mdl${m.ok ? ' ok' : ''}"><svg viewBox="0 0 24 24">${m.ok ? '<path d="m6 12.5 4 4 8-9"/>' : '<path d="M8 11V8a4 4 0 0 1 8 0v3M6.5 11h11v8h-11z"/>'}</svg></i>`;
function showMedals() {
  const l = medals(), n = l.filter(m => m.ok).length;
  dlg(`<div class="head"><div><h2>Medallas</h2><span class="small mut">${n} de ${l.length}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>${l.sort((a, b) => b.ok - a.ok || b.v / b.goal - a.v / a.goal).map(m => `<div class="md${m.ok ? ' ok' : ''}">${medalIcon(m)}<div><b>${m.name}</b><span class="small mut">${m.how}</span>${m.ok ? '' : `<div class="pb"><i style="width:${Math.min(100, m.v / m.goal * 100).toFixed(0)}%"></i></div><span class="small mut">${num(Math.floor(m.v))} de ${num(m.goal)} ${m.u}</span>`}</div></div>`).join('')}<p class="small mut">Cuenta lo que grabas con la app y las cimas que marcas.</p>`);
}
const medalRows = l => l.map(x => `<div class="md ok">${medalIcon(x)}<div><b>${x.name}</b><span class="small mut">${x.how}</span></div></div>`).join('');
function newMedals() { const l = medals().filter(m => m.ok), had = settings.med, n = had ? l.filter(m => !had.includes(m.id)) : []; if (!had || n.length) { settings.med = [...new Set((had || []).concat(l.map(m => m.id)))]; keep(); } return n; } // la primera vez solo se apuntan
// Al guardar una salida: cimas pisadas y medallas nuevas
async function cheer(r) {
  const seq0 = dseq, t0 = Date.now(); try { const b = [r.pts[0], r.pts[Math.floor(r.pts.length / 2)], r.pts[r.pts.length - 1]].map(p => cellAt(p[0], p[1]).join('_')); for (const k of new Set(b)) if (stale(readCell(k))) await Promise.race([loadCell(k), new Promise(f => setTimeout(f, 9000))]); } catch { /* sin conexion: con lo que haya */ }
  const p = addPeaks(peaksOf(r), r.date, r.id), m = newMedals(); if (!p.length && !m.length) return; paintLive(); if (D.open || dseq !== seq0 || !openRoute || openRoute.id !== r.id || Date.now() - t0 > 3500) return toast([p.length && (p.length === 1 ? `Cima nueva: ${p[0].name}` : `${p.length} cimas nuevas`), m.length && (m.length === 1 ? `Medalla: ${m[0].name}` : `${m.length} medallas nuevas`)].filter(Boolean).join('. '));
  party(p.length ? p.length === 1 ? '¡Cima conquistada!' : `¡${p.length} cimas en una salida!` : m.length === 1 ? '¡Medalla nueva!' : `¡${m.length} medallas nuevas!`, p.length === 1 ? `${p[0].name}${p[0].ele ? `, ${num(p[0].ele)} m` : ''}` : '', `${p.length > 1 ? `<p style="text-align:center">${p.slice(0, 8).map(q => esc(q.name + (q.ele ? ` (${num(q.ele)} m)` : ''))).join(', ')}</p>` : ''}${medalRows(m)}`);
}

// ---- La ruta en marcha: el gallo la recorre ----
let tour = null;
function stopTour() { if (!tour) return; cancelAnimationFrame(tour.f); tour.m.remove(); tour = null; const b = $('#tourbar'); if (b) b.hidden = true; }
function playRoute(r) {
  stopTour(); const P = r.pts, cum = Geo.cumulative(P), tot = cum[cum.length - 1], el = r.stats.max != null ? Geo.smooth(P) : null; if (!(tot > 0)) return;
  size('mini'); setChase(false); map.invalidateSize({ animate: false }); map.fitBounds(L.latLngBounds(P.map(p => [p[0], p[1]])), { padding: [30, 30], maxZoom: 15, animate: false }); if (tot > 3000) map.setZoom(Math.min(15, map.getZoom() + 1), { animate: false });
  const m = L.marker([P[0][0], P[0][1]], { zIndexOffset: 2000, interactive: false, icon: L.divIcon({ className: '', html: '<div class="gallo"><img src="mascota.webp" alt=""></div>', iconSize: [50, 50], iconAnchor: [25, 46] }) }).addTo(map);
  map.setView([P[0][0], P[0][1]], map.getZoom(), { animate: false }); const t = tour = { r, m, d: 0, v: tot / Math.max(14, Math.min(45, tot / 350)), k: 1, last: 0, run: true, i: 0, seen: new Set() }, W = (r.wps || []).map(w => ({ w, at: Geo.locate(P, cum, [w.lat, w.lon]) })).filter(x => x.at.d < 80);
  const bar = $('#tourbar'); bar.hidden = false; bar.innerHTML = `<div><b></b><span></span></div><button id="tk1" aria-label="Pausar o seguir"></button><button id="tk2" aria-label="Velocidad">x1</button><button class="x" id="tk3" aria-label="Parar">${X}</button>`; const pp = () => { $('#tk1').innerHTML = `<svg viewBox="0 0 24 24">${t.run ? '<path d="M8 5v14M16 5v14"/>' : '<path d="m8 5 11 7-11 7z"/>'}</svg>`; m.getElement()?.firstChild?.classList.toggle('still', !t.run); }; pp();
  $('#tk1').onclick = () => { if (t.d >= tot) { t.d = t.i = 0; t.seen.clear(); } t.run = !t.run; t.last = 0; pp(); if (t.run) t.f = requestAnimationFrame(step); }; $('#tk2').onclick = () => { t.k = t.k === 1 ? 2 : t.k === 2 ? 4 : 1; $('#tk2').textContent = 'x' + t.k; }; $('#tk3').onclick = () => { stopTour(); size(''); };
  function step(now) {
    if (tour !== t) return; if (openRoute !== r || tab !== 'map') return stopTour(); if (!t.run) return; const dt = t.last ? Math.min(80, now - t.last) / 1000 : 0; t.last = now; t.d = Math.min(tot, t.d + t.v * t.k * dt); while (t.i < cum.length - 2 && cum[t.i + 1] < t.d) t.i++;
    const a = P[t.i], b = P[t.i + 1] || a, u = Math.max(0, Math.min(1, (t.d - cum[t.i]) / (cum[t.i + 1] - cum[t.i] || 1))), q = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; m.setLatLng(q); m.getElement()?.firstChild?.classList.toggle('left', b[1] < a[1]);
    const c = map.latLngToContainerPoint(q), s = map.getSize(); if (!map._panAnim?._inProgress && (c.x < s.x * .22 || c.x > s.x * .72 || c.y < s.y * .3 || c.y > s.y * .75)) map.panTo(q, { duration: .7 });
    bar.querySelector('b').textContent = `Km ${num(t.d / 1000, 1)}`; bar.querySelector('span').textContent = el && el[t.i] != null ? `${num(el[t.i])} m` : r.name;
    for (const x of W) if (!t.seen.has(x) && t.d >= x.at.at) { t.seen.add(x); toast(x.w.name); }
    if (!t.stp || now - t.stp > 330 / Math.min(2, t.k)) { t.stp = now; t.ft = !t.ft; sfx('bota', { v: .45, rate: t.ft ? 1 : .88, soft: true }); }
    if (t.d >= tot) { t.run = false; pp(); sfx('llegada', { v: .7 }); return; } t.f = requestAnimationFrame(step);
  }
  t.f = requestAnimationFrame(step);
}
// El trazado se dibuja solo al abrir una ruta
function drawIn(g) { if (calm.matches) return; g.eachLayer(l => { const p = l._path; if (!p) return; let n; try { n = p.getTotalLength(); } catch { return; } if (!(n > 0) || n > 2e4) return; p.style.strokeDasharray = n; p.style.strokeDashoffset = n; p.getBoundingClientRect(); p.style.transition = 'stroke-dashoffset .9s ease-out'; p.style.strokeDashoffset = 0; const end = () => { p.style.transition = p.style.strokeDasharray = p.style.strokeDashoffset = ''; }; setTimeout(end, 950); map.once('zoomstart movestart', end); }); }

// ---- Pantalla de carga ----
function endSplash(now) { const s = $('#splash'); if (!s) return; if (now) return s.remove(); s.classList.add('out'); setTimeout(() => s.remove(), 420); }
function initFun() {
  const s = $('#splash'); if (s) { s.onclick = () => endSplash(); if (rec.state.meta || rec.state.following || calm.matches) endSplash(true); else setTimeout(endSplash, Math.max(0, 1900 - performance.now())); } // en plena salida no se hace esperar a nadie
  document.addEventListener('click', e => { const b = e.target.closest('.brand img, .empty img'); if (!b) return; b.classList.remove('jump'); void b.offsetWidth; b.classList.add('jump'); toast(anyOf(CROW)); });
  if (!settings.med) newMedals();
}
