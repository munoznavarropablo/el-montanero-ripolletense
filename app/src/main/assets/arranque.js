'use strict';
// Ultimo en cargarse: pone la app en marcha cuando ya estan todas las piezas
night(); initExtras(); initInfo(); initLive(); drawCrags(); drawVans(); poll(); initFun(); initGloss(); initNew(); try { initAmbient(); initSound(); } catch (e) { console.error(e); } setInterval(() => { if (!document.hidden) poll(); }, 1000); // con la pantalla apagada graba el servicio: no gastar bateria
if (rec.state.meta) pins(recPins, rec.draft.wps);
const kept = load('follow.json', null);
if (!kept && rec.state.following) cmd('stopFollow');
if (kept && rec.state.following) { startFollow(kept, true); N.keepScreen(true); }
go(rec.state.meta ? 'rec' : 'map');
if (kept && !rec.state.following) { ask('¿Sigues con la ruta?', `Estabas siguiendo «${kept.name}» cuando se cerró la app.`, 'Seguir', () => needGps(() => startFollow(kept))); D.querySelector('[data-x]').onclick = () => { D.close(); N.delete('follow.json'); }; }
if (N.crash() && !D.open) { ask('La app se cerró por un error', 'Si envías el informe se podrá corregir. No lleva tus rutas ni tu posición.', 'Enviar informe', () => { N.shareText(report()); N.clearCrash(); }); D.querySelector('[data-x]').onclick = () => { D.close(); N.clearCrash(); }; }
N.ready(); window.arrancada = true;
if (settings.trip) { const p = settings.trip, f = t => String(t > Date.now() ? t : 0); if (p.back > Date.now()) N.remind(f(p.turn), f(p.back)); } // al reiniciar el movil se pierden las alarmas
{ const v = phone().version; if (v && settings.ver !== v) { if (settings.ver || settings.checked) setTimeout(() => toast(`Actualizada a la versión ${v}`), 900); settings.ver = v; keep(); } }
outToday(); autoUpdate();
