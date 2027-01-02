'use strict';
// Iconos, escena de la cabecera y movimiento. Nada de aqui guarda datos: si falla o se apaga, la app funciona igual
const IC = {
  monte: '<path d="m2.5 19 6.5-11 4 6.5 2.2-3L21.5 19z"/><path d="m7 11.5 2 1.5 2-1.5"/>', medalla: '<circle cx="12" cy="9" r="5.5"/><path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7"/>', brujula: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>', gente: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20q0-6 6-6t6 6M16 5.500a3 3 0 0 1 0 5.500M17.5 14.500q3.5 1 3.5 5.5"/>',
  foto: '<path d="M3 8h4l1.5-2.500h7L17 8h4v11H3z"/><circle cx="12" cy="13" r="3.5"/>', llegar: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>', bus: '<rect x="4" y="4" width="16" height="13" rx="2.5"/><path d="M4 11h16M8 17v3M16 17v3M8 14h.01M16 14h.01"/>', tiempo: '<circle cx="8.5" cy="8" r="3.5"/><path d="M8.5 1.500v1M2 8h1M3.8 3.300l.8.8M9 20a3.7 3.7 0 1 1 .6-7.3 4.8 4.8 0 0 1 9 1.500A3 3 0 0 1 18.5 20z"/>',
  agua: '<path d="M12 3s6.5 7 6.5 11.500a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z"/><path d="M9 15a3 3 0 0 0 3 3"/>', bajar: '<path d="M12 3v11M7.5 10 12 14.5 16.5 10M4 17v3.500h16V17"/>', aviso: '<path d="M12 3 4.5 6v6c0 5 7.5 9 7.5 9s7.5-4 7.5-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>', dia: '<rect x="4" y="5" width="16" height="15.5" rx="2"/><path d="M4 10h16M8.5 2.500V6M15.5 2.500V6M12 12.500v5M9.5 15h5"/>',
  compartir: '<circle cx="6" cy="12" r="2.5"/><circle cx="17.5" cy="5.5" r="2.5"/><circle cx="17.5" cy="18.5" r="2.5"/><path d="m8.3 10.8 7-4M8.3 13.200l7 4"/>', imagen: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="m4 17 5-5.5 4 4 2.5-2.5 5 5"/><circle cx="15.5" cy="9" r="1.3"/>', vuelta: '<path d="M4 8h13l-4-4M20 16H7l4 4"/>', corta: '<circle cx="6" cy="6.5" r="2.5"/><circle cx="6" cy="17.5" r="2.5"/><path d="M8 8l12 10M8 16 20 6"/>', une: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1.5 1.500M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1.5-1.5"/>',
  habla: '<path d="M4 5h16v11h-8.500L7 20v-4H4z"/><path d="M8 9.500h8M8 12.500h5"/>', marcha: '<path d="m8 5 11 7-11 7z"/>', cruce: '<path d="M12 21v-8M12 13 6 7M12 13l6-6M6 11V7h4M18 11V7h-4"/>', libro: '<path d="M12 6.500Q8.5 4 3.5 5v13.500q5-1 8.5 1.5 3.5-2.5 8.5-1.500V5q-5-1-8.5 1.500zM12 6.500V20"/>', lupa: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5"/>', lapiz: '<path d="m4 20 1-4.500L16 4.500l3.5 3.5-11 11zM13.5 7l3.5 3.5"/>', sube: '<path d="M4 20V14M9.5 20V10M15 20v-7M20.5 20V5"/><path d="m4 9 5.5-4.500L15 8l5.5-5.5"/>',
  diana: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01"/>', presa: '<path d="M7 3v18M17 3v18"/><path d="M4.5 7.500h5M14 6h6M4 14.500h6M14.5 12h5M14.5 18h5"/>', mosqueton: '<path d="M14 3.5H9.500A4 4 0 0 0 5.500 7.500V15a5.500 5.500 0 0 0 10.700 1.800l2-6"/><path d="m14.500 4.500 3.400 4.700"/><circle cx="14" cy="3.600" r=".8"/><circle cx="18.300" cy="10" r=".8"/>', traza: '<path d="M4 19.5 14 17q4-1 1-3l-6-3.500Q6.5 9 10 8l3-.8"/><circle cx="17" cy="5.5" r="2"/>', hoja: '<path d="M6 3h8l4.5 4.500V21H6z"/><path d="M13.5 3v5h5M9 12.500h6M9 16h6"/>', tel: '<path d="M5 4h4l1.5 5-2.5 1.500a12 12 0 0 0 5.5 5.500L15 13.500l5 1.500v4q-1 1.5-3 1.500Q5 19.5 3.5 7q0-2 1.5-3z"/>', web: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.500q5 8.5 0 17M12 3.500q-5 8.5 0 17"/>', escala: '<path d="M8 3v18M16 3v18M8 7h8M8 12h8M8 17h8"/>', furgo: '<path d="M3 17V7.500h11l4 4.500h3v5"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/><path d="M9.5 17.500H15M13 7.500V12h5"/>', tres: '<path d="M12 3 20.500 7.500v9L12 21l-8.500-4.500v-9z"/><path d="M3.500 7.500 12 12l8.500-4.500M12 12v9"/>', copa: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5.500H3.500Q3.500 10 7.500 10.500M17 5.500h3.500q0 4.500-4 5M12 14v3.500M8 20.500h8M9.500 20.500q0-3 2.500-3t2.500 3"/>', pisa: '<path d="M8 4q3 0 3 4.500T8.500 13Q6 13 5.500 9T8 4zM6.500 15h3.500q0 3-1.800 3T6.500 15zM16 7q2.500 1 2.500 5t-2.500 4-3-4.500 3-4.500zM14.200 18h3.500q0 3-1.800 3t-1.700-3z"/>', alud: '<path d="M2.500 20 12 4l9.500 16z"/><path d="M12 10v4.500M12 17.300h.01"/>', mas: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8v8M8 12h8"/>'
};
const ICO = { lrt: 'copa', lhu: 'pisa', lgr: 'gente', lcm: 'habla', r3d: 'tres', pl3d: 'tres', c3d: 'tres', ralu: 'alud', fPano: 'monte', lout: 'dia', lpk: 'monte', lmd: 'medalla', lgo: 'tiempo', fGo: 'brujula', rway: 'cruce', play: 'marcha', ops0: 'habla', fops: 'habla', pho: 'foto', cph: 'foto', plph: 'foto', ptph: 'foto', gost: 'llegar', goto: 'llegar', ogo: 'llegar', plgo: 'llegar', ptgo: 'llegar', acc: 'llegar', rbus: 'bus', wea: 'tiempo', cwea: 'tiempo', plwe: 'tiempo', rpoi: 'agua', fPoi: 'agua', off: 'bajar', cmap: 'bajar', foff: 'bajar', tsal: 'dia', csal: 'dia', fsal: 'dia', fOut: 'gente', tpl: 'aviso', ftrip: 'aviso', fl1: 'aviso', fsafe: 'aviso', share: 'compartir', plsh: 'compartir', ptsh: 'compartir', card: 'imagen', newt: 'imagen', rev: 'vuelta', rcut: 'corta', rjoin: 'une', carr: 'brujula', cpdf: 'hoja', dia: 'libro', esc0: 'monte', oop: 'libro', fvi: 'lupa', pgr: 'sube', fl3: 'sube', prj: 'diana', gym0: 'presa', fkit: 'mosqueton', fl2: 'mosqueton', okit: 'mosqueton', fed: 'lapiz', oed: 'lapiz', fl4: 'llegar', ftrk: 'traza', plrt: 'traza', ptrt: 'traza', ptpa: 'traza', fTrail: 'traza', plweb: 'web', pltel: 'tel', fEsc: 'mosqueton', fClimb: 'web', fFer: 'escala', fVan: 'furgo', fPlan: 'mas' };
const icoOf = id => IC[ICO[id]] ? `<svg class="ti" viewBox="0 0 24 24" aria-hidden="true">${IC[ICO[id]]}</svg>` : '';

// ---- Cabecera: el cielo cambia con la hora y cae lo que toca en cada estacion ----
function scene(now = new Date()) {
  const h = now.getHours() + now.getMinutes() / 60, m = now.getMonth(), w = m === 11 || m < 2, // cuentas sencillas, es un dibujo
    k = h < 6 || h >= (w ? 19 : 21.5) ? 'noct' : h < 9 ? 'alba' : h < (w ? 16.5 : 19) ? 'dia' : 'ocaso', f = w ? 'nieve' : m >= 8 && m < 11 ? 'hojas' : m >= 2 && m < 5 ? 'flor' : '', t = -(performance.now() / 1000).toFixed(1); // al repintar la lista el cielo sigue donde iba
  return { k, html: `<div class="sky" style="--d:${t}s" aria-hidden="true"><i class="ry"></i><i class="sol" style="left:${k === 'noct' || h >= 13.5 ? 79 : Math.round(10 + Math.max(0, h - 6))}%"></i><i class="nb n1"></i><i class="nb n2"></i>${k === 'noct' ? '' : '<i class="av"><svg viewBox="0 0 40 14"><path d="M2 8q5-7 9 0 4-7 9 0M26 5q3-4 6 0 3-4 6 0"/></svg></i>'}<i class="mt a"></i><i class="mt b"></i><i class="mt c"></i>${f ? `<b class="${f}">${'<i></i>'.repeat(10)}</b>` : ''}</div>` };
}

// ---- Entrada de cada pantalla ----
let enterT = new WeakMap();
function enter(el) {
  if (calm.matches) return; el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); clearTimeout(enterT.get(el)); enterT.set(el, setTimeout(() => el.classList.remove('enter'), 1300));
  el.querySelectorAll('.nums:not(.live) b').forEach((b, i) => i < 9 && countUp(b, i * 45));
}
// Las cifras suben hasta su valor. El texto de verdad no se toca: encima se pinta otro mientras dura
function countUp(b, wait = 0) {
  const n = b.firstChild, s = n && n.nodeType === 3 ? n.data : '', m = /^([+−-]?)(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d+))?$/.exec(s); if (!m) return; const to = +(m[2].replace(/\./g, '') + '.' + (m[3] || 0)), dec = m[3] ? m[3].length : 0; if (!(to > 2)) return;
  const t0 = performance.now() + wait, put = v => { b.dataset.up = m[1] + num(v, dec); }; put(0); b.classList.add('cu');
  const step = t => { if (!b.isConnected) return; const k = Math.max(0, Math.min(1, (t - t0) / 650)); if (k >= 1) { b.classList.remove('cu'); delete b.dataset.up; return; } put(to * (1 - (1 - k) ** 3)); requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
const titleOf = el => { const h = el.querySelector('h2'); return h ? h.textContent : ''; };
let sheetKey = '', dlgKey = '', segAt = 0, libKey = '';
function sheetIn() { const k = sheet.hidden ? '' : `${tab}|${tab === 'rec' ? recMode : openRoute ? 'r' + openRoute.id : openCrag ? 'c' + openCrag.id : titleOf(sheet)}`; if (k === sheetKey) return; sheetKey = k; if (k) enter(sheet); }
function dlgIn() { D.querySelectorAll('.pick[id]').forEach(b => { if (!b.querySelector('svg')) b.insertAdjacentHTML('afterbegin', icoOf(b.id)); }); const k = titleOf(D); if (k === dlgKey && D.open) return; dlgKey = k; enter(D); }
function libIn() { // la marca de la pestana se desliza y la lista entra por el lado que toca
  const l = $('#library'), s = l.querySelector('.seg'); if (!s) return; const i = [...s.querySelectorAll('button')].findIndex(b => b.classList.contains('on')), fresh0 = libKey !== libMode; const d = document.createElement('i'); d.className = 'sld'; d.style.transform = `translateX(${segAt * 100}%)`; s.prepend(d);
  if (fresh0) { l.classList.toggle('izq', i < segAt); void d.offsetWidth; d.classList.add('go'); d.style.transform = `translateX(${i * 100}%)`; segAt = i; libKey = libMode; enter(l); }
  parallax();
}
const parallax = () => { const b = $('#library .brand'); if (b) b.style.setProperty('--s', Math.min(200, $('#library').scrollTop) + 'px'); };

// ---- Chispa de comic donde tocas ----
function spark(x, y, big) {
  if (calm.matches) return; const s = document.createElement('i'); s.className = 'spk' + (big ? ' big' : ''); s.style.left = x + 'px'; s.style.top = y + 'px'; s.innerHTML = `<svg viewBox="-30 -30 60 60">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path transform="rotate(${a})" d="M0-13V-25"/>`).join('')}</svg>`;
  (D.open ? D : document.body).append(s); setTimeout(() => s.remove(), 420);
}
// ---- Cartel que cruza la pantalla: no para nada ni hay que tocarlo ----
function flash(t, sub = '') {
  if (calm.matches || D.open || fullClose || document.hidden) return; document.querySelectorAll('.flash').forEach(e => e.remove()); const f = document.createElement('div'); f.className = 'flash'; f.setAttribute('aria-hidden', 'true'); f.innerHTML = `<div><img src="mascota.webp" alt=""><p><b>${esc(t)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</p></div>`; document.body.append(f); setTimeout(() => f.remove(), 2300);
}
let kmSeen = null;
function kmFlash() { // un cartel por kilometro; con la pantalla apagada solo se lleva la cuenta
  const d = rec.stats ? rec.stats.dist : 0, k = Math.floor(d / 1000); if (kmSeen == null || k < kmSeen) { kmSeen = k; return; } if (k > kmSeen) { kmSeen = k; flash(`¡Kilómetro ${num(k)}!`, `+${num(rec.stats.up)} m de subida`); }
}
function kmBar(moving) { const b = $('#kmb'); if (!b) return; const d = rec.stats ? rec.stats.dist : 0, k = Math.floor(d / 1000), u = d / 1000 - k; b.hidden = !rec.pts.length; b.style.setProperty('--p', (u * 100).toFixed(1) + '%'); b.classList.toggle('mv', !!moving); const t = `${num(Math.ceil((1 - u) * 100) * 10)} m para el km ${num(k + 1)}`, e = b.querySelector('span'); if (e.textContent !== t) e.textContent = t; }

// ---- Cambio de dia a noche: se abre en circulo desde donde tocas ----
function nightFx(el) {
  const r = el.closest('label').getBoundingClientRect(), x = r.left + 13, y = r.top + r.height / 2; if (calm.matches || !document.startViewTransition) return night();
  document.startViewTransition(night).ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${Math.hypot(innerWidth, innerHeight)}px at ${x}px ${y}px)`] }, { duration: 480, easing: 'ease-in', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}

// ---- El gallo se asoma cuando el mapa lleva un rato quieto ----
let touched = Date.now(), peeks = 0;
function peek() {
  if (peeks >= 3 || calm.matches || document.hidden || Date.now() - touched < 25000 || tab !== 'map' || !sheet.hidden || D.open || topoOpen || fullClose || plan || follow || rec.state.meta || !$('#poiBar').hidden || $('#peek')) return; peeks++;
  const b = document.createElement('button'); b.id = 'peek'; b.setAttribute('aria-label', 'Saludar al gallo'); b.innerHTML = '<img src="mascota.webp" alt="">'; $('#stage').append(b); const end = () => b.remove(); setTimeout(end, 6000); touched = Date.now(); sfx('cloqueo', { v: .5 }); b.onclick = () => { end(); toast(anyOf(CROW)); sfx('gallo'); };
}
function quiet() { document.body.classList.toggle('quiet', !!rec.state.meta && (!!settings.eco || rec.state.bat > 0 && rec.state.bat <= 20 && !rec.state.chg)); } // grabando con poca bateria, nada de adornos en bucle
function setCalm() { document.body.classList.toggle('calm', !!settings.calm); }

function initGloss() {
  setCalm(); const nav = $('#nav'), mark = document.createElement('i'); mark.id = 'navi'; nav.prepend(mark);
  const moveNav = () => { const i = [...nav.querySelectorAll('button')].findIndex(b => b.classList.contains('on')); if (i >= 0) mark.style.transform = `translateX(${i * 100}%)`; }; moveNav(); new MutationObserver(moveNav).observe(nav, { attributes: true, subtree: true, attributeFilter: ['class'] });
  new MutationObserver(sheetIn).observe(sheet, { childList: true, attributes: true, attributeFilter: ['hidden'] }); new MutationObserver(m => { if (m.some(x => [...x.addedNodes].some(n => !/^(spk|conf)/.test(n.className || '')))) dlgIn(); }).observe(D, { childList: true }); D.addEventListener('close', () => { dlgKey = ''; });
  new MutationObserver(libIn).observe($('#library'), { childList: true }); new MutationObserver(() => { if ($('#library').hidden) libKey = ''; }).observe($('#library'), { attributes: true, attributeFilter: ['hidden'] });
  $('#library').addEventListener('scroll', parallax, { passive: true });
  document.addEventListener('pointerdown', () => { touched = Date.now(); }, { passive: true, capture: true });
  document.addEventListener('click', e => { const b = e.target.closest?.('button'); if (!b || b.disabled || !b.matches('.b,.tile,.pick,#nav button,.fav,.chips button,#tools button,.stars button')) return; const r = b.getBoundingClientRect(), x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top + r.height / 2, big = b.matches('.b.go,.fav'); setTimeout(() => spark(x, y, big)); }, true);
  setInterval(() => { quiet(); peek(); }, 5000);
}

// ---- Puesta en marcha de lo nuevo (1.25) ----
function takeMarks() { // puntos marcados desde la pantalla de bloqueo
  if (!N.marks || !rec.state.meta) return; const s = N.marks(); if (!s) return; let n = 0; for (const l of s.split('\n')) { const f = l.split(','); if (f.length < 4 || !isFinite(+f[0])) continue; rec.draft.wps.push({ lat: +f[0], lon: +f[1], ele: f[2] === '' ? null : +f[2], name: `Punto de las ${hour(+f[3])}` }); n++; } if (!n) return; save('draft.json', rec.draft); recPins.clearLayers(); pins(recPins, rec.draft.wps); toast(n === 1 ? 'Añadido el punto que marcaste' : `Añadidos ${n} puntos que marcaste`);
}
function initNew() { gSync(); if (settings.hrDev && N.pulse && rec.state.meta) { pulse.n = settings.hrDev.n; pulse.st = 'conn'; N.pulse('go:' + settings.hrDev.a); } setTimeout(() => gPull(true), 2500); }
