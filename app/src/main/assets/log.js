// Guarda los ultimos errores de la interfaz para poder mandarlos en un informe
(() => {
  const N = window.Native; let l = []; try { l = JSON.parse(N.read('errors.json')) || []; } catch { }
  const add = m => { m = String(m).slice(0, 700); if (l.length && l[l.length - 1].m === m) return; l.push({ t: new Date().toISOString(), m }); l = l.slice(-15); try { N.write('errors.json', JSON.stringify(l)); } catch { } };
  addEventListener('error', e => { if (e.message) add(`${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno}) ${e.error?.stack || ''}`); });
  addEventListener('unhandledrejection', e => add('Promesa: ' + (e.reason?.stack || e.reason)));
  window.errorLog = { list: () => l, clear: () => { l = []; N.delete('errors.json'); } };
})();
