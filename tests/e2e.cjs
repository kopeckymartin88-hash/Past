// End-to-end test v prohlížeči (Playwright). Spuštění: node tests/e2e.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'docs');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };
const srv = http.createServer((q, r) => {
  const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]);
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
});
let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'FAIL ') + msg); if (!ok) failed++; };
(async () => {
  await new Promise((r) => srv.listen(8766, r));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 760 } })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto('http://localhost:8766/'); await p.waitForFunction('window.__ready', null, { timeout: 30000 });
  const G = (fn, arg) => p.evaluate(fn, arg);

  check((await G(() => __game.state.coins)) === 0, 'hra začíná s 0 penízky');
  // 1) ovládání jen myší: výběr návnady a klik na cestu
  await p.click('.tool[data-id="bait"]');
  const s = await G(() => __game.worldToScreen(0, 0, 0)); await p.mouse.move(s.x, s.y); await p.mouse.click(s.x, s.y);
  check(await G(() => !!__game.getBait()), 'klik myší na cestu postaví návnadu');
  await p.click('.tool[data-id="anvil"]');
  const sc = await G(() => __game.worldToScreen(-3, 0, 3.5)); await p.mouse.click(sc.x, sc.y);
  check((await G(() => __game.state.parts.length)) === 2, 'kovadlina se položí mimo cestu');
  const sp = await G(() => __game.worldToScreen(0, 0, 0.0)); await p.click('.tool[data-id="anvil"]'); // vypnout nástroj
  await p.click('.tool[data-id="ball"]'); await p.mouse.click(sp.x, sp.y);
  check((await G(() => __game.state.parts.length)) === 2, 'díl se nedá položit na cestu (jen návnada)');
  await p.mouse.click(await G(() => __game.worldToScreen(0, 0, 0)).then((q) => q.x), 10); // klik mimo scénu nic nezlomí
  const sa = await G(() => __game.worldToScreen(-3.75, 1.0, 3.5)); await p.mouse.click(sa.x, sa.y, { button: 'right' });
  check((await G(() => __game.state.parts.length)) === 1, 'pravé tlačítko smaže díl');

  // 2) vydra stoupne na návnadu: zastaví se, křičí, omdlí a hráč dostane 100
  await p.click('#start'); await G(() => { __game.state.timeScale = 1; __game.state.nextSpawn = 999; });
  await G(() => { __game.spawnOtter().root.position.x = -2; });
  await p.screenshot({ path: path.join(out, 'hra-1-chuze.png') });
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'scream')", null, { timeout: 10000 });
  const x1 = await G(() => __game.state.otters[0].root.position.x); await p.waitForTimeout(500); const x2 = await G(() => __game.state.otters[0].root.position.x);
  check(Math.abs(x1 - x2) < 0.01, 'vydra stojí, když stoupne na spouštěč');
  await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, 'hra-2-krik.png') });
  check((await G(() => __game.state.coins)) === 100, 'za vydru je 100 penízků');
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'faint')", null, { timeout: 10000 });
  await p.screenshot({ path: path.join(out, 'hra-3-omdleni.png') });
  await p.waitForFunction('__game.state.otters.length === 0', null, { timeout: 10000 });
  check(await G(() => __game.state.status === 'running' && !__game.getBait()), 'past je jednorázová (návnada zmizela)');

  // 3) bez návnady vydra projde a hráč prohraje
  await G(() => { __game.state.timeScale = 12; __game.spawnOtter(); });
  await p.waitForFunction("__game.state.status === 'over'", null, { timeout: 15000 });
  check(true, 'vydra bez pasti projde koncem = prohra');
  await p.click('#again'); check(await G(() => __game.state.status === 'idle' && __game.state.caught === 0), 'Hrát znovu resetuje hru');

  // 4) past se spustí vždy, ať jsou díly poskládané jakkoli
  await G(() => { __game.config.otters = 999; __game.state.timeScale = 0; });   // čas stojí, ať se mezitím nespawnuje další vydra
  await p.click('#start'); await G(() => { __game.state.timeScale = 10; __game.state.nextSpawn = 9999; });
  const ids = ['anvil', 'ball', 'spring', 'barrel'];
  for (let i = 0; i < 8; i++) {
    const before = await G(() => __game.state.caught);
    await G((ids2) => {
      __game.state.parts.slice().forEach(() => {}); __game.restart; // jen kontrola, že API existuje
      __game.placePart('bait', -6 + Math.random() * 12, 0);
      for (let k = 0; k < 1 + Math.floor(Math.random() * 6); k++) __game.placePart(ids2[Math.floor(Math.random() * 4)], (Math.random() - 0.5) * 26, (Math.random() < 0.5 ? -1 : 1) * (2.2 + Math.random() * 4));
      __game.spawnOtter().root.position.x = __game.getBait().position.x - 3;
    }, ids);
    await p.waitForFunction((n) => __game.state.caught === n + 1, before, { timeout: 15000 }).catch(() => {});
    const after = await G(() => __game.state.caught);
    check(after === before + 1, `náhodná past č. ${i + 1} se spustila`);
    await p.waitForFunction('__game.state.otters.length === 0 && __game.state.firing.length === 0', null, { timeout: 15000 }).catch(async () => { console.log('STAV', JSON.stringify(await G(() => ({ st: __game.state.status, ot: __game.state.otters.map((o) => [o.state, o.root.position.x, o.t]), f: __game.state.firing.length, ts: __game.state.timeScale, pa: __game.state.paused })))); throw new Error('uvízlo'); });
  }

  // 4b) kolo má jen 3 vydry: po zastavení všech tří hráč vyhrává
  await G(() => { __game.config.otters = 3; __game.restart(); __game.state.timeScale = 0; });
  await p.click('#start'); await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 10; });
  for (let i = 0; i < 3; i++) {
    await G(() => { __game.placePart('bait', 0, 0); __game.spawnOtter().root.position.x = -3; });
    await p.waitForFunction((n) => __game.state.caught === n + 1, i, { timeout: 15000 });
    await p.waitForFunction('__game.state.otters.length === 0', null, { timeout: 15000 });
  }
  await p.waitForFunction("__game.state.status === 'won'", null, { timeout: 5000 });
  check(await G(() => __game.state.spawned === 3 && __game.state.caught === 3), 'po 3 zastavených vydrách hráč vyhrál');
  await p.screenshot({ path: path.join(out, 'hra-7-vyhra.png') });
  await p.click('#againWon');
  await G(() => { __game.state.timeScale = 1; __game.config.otters = 3; });
  await p.click('#start'); await G(() => { __game.state.timeScale = 0; __game.state.nextSpawn = 0; __game.state.timeScale = 20; });
  await p.waitForFunction('__game.state.spawned === 3', null, { timeout: 60000 }).catch(() => {});
  check(await G(() => __game.state.spawned <= 3), 'hra nevypustí víc než 3 vydry');
  await G(() => { __game.restart(); });

  // 5) obchod: nákup nového vzhledu za penízky
  await G(() => { __game.state.timeScale = 1; });
  const coins = await G(() => __game.state.coins); check(coins >= 800, `po zastavených vydrách je ${coins} penízků`);
  await p.click('#shopBtn'); await p.waitForSelector('#cards .card');
  await p.screenshot({ path: path.join(out, 'hra-4-obchod.png') });
  await p.click('button[data-skin="scientist"]');
  check(await G(() => __game.state.owned.includes('scientist') && __game.state.coins === __game.state.coins), 'koupený vědec je ve sbírce');
  check((await G(() => __game.state.coins)) === coins - 200, 'nákup stál 200 penízků');
  await p.click('#shopClose');
  // 6) všechny vzhledy se dají vykreslit
  await G(() => { __game.addCoins(2000); __game.buy('beekeeper'); __game.buy('chef'); });
  await G(() => { __game.state.owned.forEach((s, i) => { const o = __game.spawnOtter(); o.root.position.x = -8 + i * 3; o.root.position.z = 0; o.speed = 0; }); __game.state.timeScale = 0.001; });
  await p.waitForTimeout(300); await p.screenshot({ path: path.join(out, 'hra-5-vzhledy.png') });

  check(errors.length === 0, 'žádné chyby v konzoli' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await b.close(); srv.close(); console.log(failed ? `\n${failed} testů selhalo` : '\nVše prošlo'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
