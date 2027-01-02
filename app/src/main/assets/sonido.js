'use strict';
// Sonido. Todos los efectos estan hechos para esta app (snd/*.ogg). Si algo falla aqui, la app sigue muda y ya esta
const SND = ['toque', 'toque2', 'pestana', 'abre', 'cierra', 'si', 'no', 'favorito', 'guardado', 'borrado', 'error', 'aviso', 'camara', 'chapa', 'papel', 'empieza', 'pausa', 'sigue', 'termina', 'km', 'cima', 'medalla', 'gallo', 'cloqueo', 'bota', 'mensaje', 'conecta', 'vuelo', 'estampida', 'izquierda', 'derecha', 'cruce', 'desvio', 'vuelta', 'llegada', 'marcha', 'f_viento', 'f_lluvia', 'f_pajaros', 'f_grillos'];
const sndCfg = () => ({ on: true, v: .7, amb: true, route: true, crow: true, ...(settings.snd || {}) });
const Snd = (() => {
  let ac = null, out = null, last = 0, lastAt = 0, idle = 0, ringAt = 0, ringOk = true, bed = null; const bufs = new Map(), live = new Set();
  const ring = () => { if (!N.ringer) return true; if (Date.now() - ringAt > 2500) { ringAt = Date.now(); try { ringOk = N.ringer() === 2; } catch { ringOk = true; } } return ringOk; }; // movil en silencio o vibracion: callados
  const ctx = () => { if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { ac = new C({ latencyHint: 'interactive' }); out = ac.createGain(); out.connect(ac.destination); } catch { ac = null; return null; } } if (ac.state === 'suspended') ac.resume().catch(() => {}); return ac; };
  const load = n => { if (!bufs.has(n)) bufs.set(n, fetch(`snd/${n}.ogg`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(Error(n))).then(b => new Promise((ok, no) => ctx().decodeAudioData(b, ok, no))).catch(() => { bufs.delete(n); return null; })); return bufs.get(n); };
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (ac && !live.size && !bed && ac.state === 'running') ac.suspend().catch(() => {}); }, 9000); }; // sin sonar no gasta bateria
  async function play(n, o = {}) { // o: rate, v, force (lo pide el usuario a proposito), to (otra salida, para el video)
    const c = sndCfg(); if (!o.force && (!c.on || document.hidden || !ring())) return null; if (!o.force && !o.soft) last = performance.now(); if (!ctx()) return null;
    const t0 = performance.now(), b = await load(n); if (!b || !o.force && performance.now() - t0 > 400) return null; // si ha tardado en cargar ya no pega
    try { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = !!o.loop; s.playbackRate.value = o.rate || 1; g.gain.value = (o.v ?? 1) * (o.to ? 1 : c.v); s.connect(g); g.connect(o.to || out); s.start(); live.add(s); s.onended = () => { live.delete(s); g.disconnect(); rest(); }; rest(); return { s, g, stop(f = .25) { try { g.gain.setTargetAtTime(0, ac.currentTime, f / 3); s.stop(ac.currentTime + f * 1.5); } catch { /* ya parado */ } } }; } catch { return null; }
  }
  const tap = (n, o) => { const t = performance.now(); if (t - lastAt < 45) return; lastAt = t; setTimeout(() => { if (last < t) play(n, { ...o, soft: true }); }, 30); }; // si el toque abre algo que ya suena, no se pisan
  let bedNo = 0; async function ambient(n, v = .5) { const me = ++bedNo, old = bed; bed = null; if (old) old.stop(.8); if (!n || !sndCfg().amb) return; const p = await play(n, { loop: true, v, soft: true }); if (me !== bedNo) { if (p) p.stop(.1); return; } bed = p; }
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend().catch(() => {}); else if (bed) ac.resume().catch(() => {}); });
  return { play, tap, ambient, load, ctx, get bed() { return bed; }, warm: () => ['toque', 'toque2', 'pestana', 'abre', 'cierra', 'si', 'no'].forEach(load), reset: () => { ringAt = 0; } };
})();
const sfx = (n, o) => { try { Snd.play(n, o); } catch { /* sin sonido */ } };
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16]; const note = i => 2 ** (PENTA[Math.max(0, i) % 8] / 12);

// Cada mensaje suena a lo que es
function toastSound(m) {
  const t = String(m); if (/…$/.test(t)) return; if (/^(Ruta guardada)/.test(t)) return sfx('termina'); if (/borrad|eliminad|descartad|quitad/i.test(t)) return sfx('borrado');
  if (/^(no |aún no|sin )|no se ha|no he podido|comprueba|no responde|demasiado|espera a|fallo|error/i.test(t)) return sfx('error'); if (/guardad|añadid|apuntad|importad|copiad|lista|hecho|actualizada/i.test(t)) return sfx('guardado'); sfx('aviso', { v: .6 });
}
function clickSound(e) {
  const b = e.target.closest?.('button,label.chk,select,summary'); if (!b || b.disabled || document.body.classList.contains('quiet')) return; if (b.matches('label.chk')) return; // suena al cambiar, no al tocar
  if (b.matches('#nav button')) return Snd.tap('pestana', { rate: note([...b.parentNode.querySelectorAll('button')].indexOf(b)) }); if (b.matches('.seg button')) return Snd.tap('pestana', { rate: note([...b.parentNode.querySelectorAll('button')].indexOf(b) + 1) });
  if (b.matches('.fav')) return Snd.tap('favorito'); if (b.matches('.stars button')) return Snd.tap('si', { rate: note([...b.parentNode.querySelectorAll('button')].indexOf(b)) }); if (b.matches('.chips button')) return Snd.tap('toque', { rate: note([...b.parentNode.querySelectorAll('button')].indexOf(b) % 6) * .9 });
  if (b.matches('.x,[data-x]')) return Snd.tap('toque', { rate: .8 }); if (b.matches('.warn')) return Snd.tap('no'); Snd.tap(b.matches('.go,.tile,.pick,#bSearch') ? 'toque2' : 'toque', { rate: .96 + Math.random() * .08 });
}
const ambientNow = code => { const h = new Date().getHours(); return code >= 51 && code < 71 || code >= 80 && code < 83 || code >= 95 ? 'f_lluvia' : code >= 45 ? 'f_viento' : h < 7 || h >= 21 ? 'f_grillos' : 'f_pajaros'; };
function applySnd() { const c = sndCfg(); if (N.setSound) N.setSound(c.route, Math.round(c.v * 100)); Snd.reset(); if (!c.on || !c.amb) Snd.ambient(''); }

const WAYSND = [['izquierda', 'Cruce a la izquierda', 'Dos silbidos que bajan'], ['derecha', 'Cruce a la derecha', 'Dos silbidos que suben'], ['cruce', 'Cruce, sigue recto', 'Dos pitidos iguales'], ['desvio', 'Te has desviado', 'Corneta que alterna dos notas'], ['vuelta', 'Has vuelto a la ruta', 'Corneta que sube'], ['km', 'Un kilómetro más', 'Tres notas de xilófono'], ['llegada', 'Final de la ruta', 'La fanfarria larga'], ['pausa', 'Grabación en pausa', 'Baja'], ['sigue', 'Grabando otra vez', 'Sube']];
const FUNSND = [['gallo', 'Canto'], ['cloqueo', 'Cloqueo'], ['cima', 'Cima'], ['medalla', 'Medalla'], ['empieza', 'En marcha'], ['marcha', 'La marcha del gallo'], ['bota', 'Bota'], ['chapa', 'Mosquetón'], ['camara', 'Cámara'], ['estampida', 'Pedrusco'], ['mensaje', 'Mensaje'], ['f_pajaros', 'Pájaros'], ['f_grillos', 'Grillos'], ['f_viento', 'Viento'], ['f_lluvia', 'Lluvia']];
let trying = null; const stopTry = () => { if (trying) trying.stop(.2); trying = null; };
function soundSetup() {
  const c = sndCfg(), set = (k, v) => { settings.snd = { ...sndCfg(), [k]: v }; keep(); applySnd(); }, box = (k, t) => `<label class="chk"><input type="checkbox" data-sk="${k}"${c[k] ? ' checked' : ''}> ${t}</label>`;
  dlg(`<div class="head"><div><h2>Sonidos</h2></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>${box('on', 'Sonidos al usar la app')}${box('amb', 'Ambiente: pájaros, viento, lluvia')}${box('crow', 'El gallo canta al abrir, una vez al día')}${box('route', 'Avisos en ruta, también con la pantalla apagada')}
    <label for="sVol">Volumen</label><input type="range" id="sVol" min="10" max="100" step="5" value="${Math.round(c.v * 100)}"><p class="small mut">Con el móvil en silencio o en vibración la app se calla. Con auriculares, los avisos en ruta siguen sonando.</p>
    <h2 class="sub">Qué significa cada aviso</h2>${WAYSND.map(w => `<button class="item snd" data-p="${w[0]}"><i><svg viewBox="0 0 24 24"><path d="m8 5 11 7-11 7z"/></svg></i><div><strong>${w[1]}</strong><span class="small mut">${w[2]}</span></div></button>`).join('')}
    <h2 class="sub">La gramola del gallo</h2><div class="chips gram">${FUNSND.map(f => `<button data-p="${f[0]}">${f[1]}</button>`).join('')}</div>`);
  D.querySelectorAll('[data-sk]').forEach(i => i.onchange = () => set(i.dataset.sk, i.checked)); $('#sVol').oninput = e => { settings.snd = { ...sndCfg(), v: e.target.value / 100 }; }; $('#sVol').onchange = () => { keep(); applySnd(); Snd.play('km', { force: true }); };
  D.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => { const was = b.classList.contains('on'); stopTry(); D.querySelectorAll('[data-p].on').forEach(x => x.classList.remove('on')); if (was) return; b.classList.add('on'); const me = trying = await Snd.play(b.dataset.p, { force: true }); if (!me) { b.classList.remove('on'); return; } const old = me.s.onended; me.s.onended = () => { old(); b.classList.remove('on'); }; if (!D.open) stopTry(); });
}
function initSound() {
  applySnd(); document.addEventListener('click', clickSound, true); document.addEventListener('pointerdown', () => { Snd.ctx(); Snd.warm(); }, { once: true, passive: true });
  document.addEventListener('change', e => { const t = e.target; if (t.matches?.('input[type=checkbox]')) Snd.tap(t.checked ? 'si' : 'no'); else if (t.matches?.('select')) Snd.tap('toque2'); }, true);
  let wasOpen = false; new MutationObserver(() => { if (D.open === wasOpen) return; wasOpen = D.open; if (!wasOpen) { stopTry(); if (!fullClose) Snd.ambient(''); } Snd.tap(wasOpen ? 'abre' : 'cierra'); }).observe(D, { attributes: true, attributeFilter: ['open'] });
  new MutationObserver(() => { if (!$('#topo').hidden) sfx('papel'); }).observe($('#topo'), { attributes: true, attributeFilter: ['hidden'] });
  D.addEventListener('click', e => { const m = e.target.closest('.mdl'); if (!m || calm.matches) return; m.classList.remove('spin'); void m.offsetWidth; m.classList.add('spin'); sfx('chapa', { rate: m.classList.contains('ok') ? 1 : .6 }); });
  const d = ymd(), h = new Date().getHours(), c = sndCfg(); if (c.on && c.crow && settings.crowed !== d && h >= 8 && h < 22 && !rec.state.meta && !calm.matches) { settings.crowed = d; keep(); setTimeout(() => sfx('gallo', { v: .55 }), 900); }
}
