// entra no modo solo sozinho (testes): await (await import('/src/dev/entrar.js')).solo()  (chamar de novo se ainda não ficou pronto)
export async function solo() {
  const t0 = performance.now(), w = (ms) => new Promise((r) => setTimeout(r, ms));
  while (!document.getElementById('lb-solo') && !performance.getEntriesByName('ld0').length) await w(100);
  document.getElementById('lb-solo')?.click();
  while (!performance.getEntriesByName('ld1').length && performance.now() - t0 < 26000) await w(200);
  const m = (n) => performance.getEntriesByName(n)[0]?.startTime;
  return { pronto: !!window.__game, carregamento: Math.round(m('ld1') - m('ld0')), etapas: performance.getEntriesByType('mark').filter((e) => e.name.startsWith('ld:')).map((e) => e.name.slice(3) + ' ' + Math.round(e.startTime - m('ld0'))).join(' · '), shaders: window.__game?.renderer.info.programs.length };
}
// cria uma sala online e entra nela (host)
export async function sala(nome = 'teste') {
  const t0 = performance.now(), w = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (i) => document.getElementById(i);
  if (!performance.getEntriesByName('ld0').length) {
    while (!$('lb-online')) await w(100);
    $('lb-online').click(); $('lb-url').value = location.origin.replace(/^http/, 'ws'); $('lb-connect').click();
    while ($('lb-mp').style.display === 'none' && performance.now() - t0 < 8000) await w(100);
    $('lb-room').value = nome; $('lb-create').click();
  }
  return solo();
}
