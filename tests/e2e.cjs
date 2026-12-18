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
  const requested = []; p.on('request', (r) => requested.push(r.url()));
  await p.goto('http://localhost:8766/'); await p.waitForFunction('window.__ready', null, { timeout: 30000 });
  const G = (fn, arg) => p.evaluate(fn, arg);
  const tool = async (id) => { const cat = await G((i) => __game.partDefs.find((d) => d.id === i).cat, id); await p.click(`.tab[data-cat="${cat}"]`); await p.click(`.tool[data-id="${id}"]`); };
  await G(() => { __game.config.notice.chance = 0; __game.config.notice.perLevel = 0; __game.config.uses.limit = 1e9; });   // běžné testy: žádná všímavá vydra (náhoda)

  check(['main.js', 'otter.js', 'parts.js', 'config.json', 'skins.json', 'parts.json'].every((f) => requested.some((u) => u.includes(f + '?v='))), 'soubory hry se načítají s číslem verze (po aktualizaci žádná stará cache)');
  check((await G(() => __game.state.coins)) === 0, 'hra začíná s 0 penízky');
  check(await G(() => !!__game.getBait() && __game.getBait().position.z === 0), 'návnada je nachystaná na cestě');
  check((await p.$$('.tool[data-id="bait"]')).length === 0, 'návnada není v liště nástrojů (pokládat se nedá)');
  // 1) ovládání jen myší: díly se pokládají na cestu
  await tool('anvil');
  const s = await G(() => __game.worldToScreen(-4, 0, 0)); await p.mouse.move(s.x, s.y); await p.mouse.click(s.x, s.y);
  check((await G(() => __game.state.parts.length)) === 1, 'klik myší na cestu položí kovadlinu');
  await tool('ball');
  const off = await G(() => __game.worldToScreen(-3, 0, 3.5)); await p.mouse.click(off.x, off.y);
  check((await G(() => __game.state.parts.length)) === 2, 'past jde položit i mimo pěšinku (přilétne odkudkoli)');
  check(await G(() => { const q = __game.state.parts[1], b = __game.getBait().position; return Math.abs(q.userData.face - Math.atan2(-(b.z - q.position.z), b.x - q.position.x)) < 1e-6 && Math.abs(q.position.z - 3.5) < 0.15; }), 'past mimo pěšinku je otočená přímo k návnadě');
  check((await G(() => __game.placePart('ball', -3, 9))) === null && (await G(() => __game.placePart('ball', 40, 0))) === null, 'mimo hřiště se past položit nedá');
  const sa = await G(() => __game.worldToScreen(-4, 1.0, 0.75)); await p.mouse.click(sa.x, sa.y, { button: 'right' });
  check((await G(() => __game.state.parts.length)) === 1, 'pravé tlačítko smaže díl');
  const sb = await G(() => __game.worldToScreen(-3, 0.45, 3.5)); await p.mouse.click(sb.x, sb.y, { button: 'right' });
  check((await G(() => __game.state.parts.length)) === 0, 'smazán i díl mimo pěšinku');
  await p.mouse.click(s.x, s.y); await tool('spring'); await p.mouse.click((await G(() => __game.worldToScreen(5, 0, 0))).x, s.y);
  check((await G(() => __game.state.parts.length)) === 2, 'na cestu jde položit víc dílů');

  // 2) vydra stoupne na návnadu: zastaví se, křičí, omdlí a hráč dostane 100
  await p.click('#start'); await G(() => { __game.state.timeScale = 1; __game.state.nextSpawn = 999; });
  const before2 = await G(() => __game.state.parts.map((q) => [q.userData.partId, q.position.x, q.position.z]));
  await G(() => { __game.spawnOtter().root.position.x = -1; });
  await p.screenshot({ path: path.join(out, 'hra-1-chuze.png') });
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'react')", null, { timeout: 10000 });
  const x1 = await G(() => __game.state.otters[0].root.position.x); await p.waitForTimeout(500); const x2 = await G(() => __game.state.otters[0].root.position.x);
  check(Math.abs(x1 - x2) < 0.01, 'vydra stojí, když stoupne na spouštěč');
  await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, 'hra-2-krik.png') });
  check((await G(() => __game.state.coins)) === 0, 'peníze nejsou, dokud vydra neomdlela');
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'faint')", null, { timeout: 10000 });
  check((await G(() => __game.state.otters[0].hits)) === 2, 'dva díly pasti = dva údery');
  check((await G(() => __game.state.coins)) === 100, 'omdlená vydra = 100 penízků');
  await p.screenshot({ path: path.join(out, 'hra-3-omdleni.png') });
  await p.waitForFunction('__game.state.otters.length === 0 && __game.state.firing.length === 0', null, { timeout: 15000 });
  const after2 = await G(() => __game.state.parts.map((q) => [q.userData.partId, q.position.x, q.position.z, q.userData.busy]));
  check(JSON.stringify(before2) === JSON.stringify(after2.map((q) => q.slice(0, 3))) && after2.every((q) => !q[3]), 'pasti se nerozpadly: zůstaly na místě a znovu se natáhly');

  // 2b) samotná návnada není past: bez dílů se nic nestane (vydra nezastaví, nekřičí)
  await G(() => { __game.state.timeScale = 1; __game.clearParts(); });                       // žádné díly
  const x0 = await G(() => { const o = __game.spawnOtter(); o.root.position.x = 0; return o.root.position.x; });
  await p.waitForTimeout(1500);
  const info = await G(() => ({ st: __game.state.otters[0].state, x: __game.state.otters[0].root.position.x, hits: __game.state.otters[0].hits }));
  check(info.st === 'walk' && info.x > 1.5 && info.hits === 0, 'vydra přešla přes samotnou návnadu bez reakce');
  await G(() => { __game.state.otters.forEach((o) => o.root.position.x = 9); });
  await p.waitForFunction('__game.state.otters.length === 0 || __game.state.status === "over"', null, { timeout: 15000 });
  await p.click('#again').catch(() => {});
  await G(() => { __game.restart(); });
  await p.click('#start'); await G(() => { __game.state.nextSpawn = 999; });
  await tool('anvil');
  await p.mouse.click((await G(() => __game.worldToScreen(-4, 0, 0))).x, (await G(() => __game.worldToScreen(-4, 0, 0))).y);
  await tool('spring');
  await p.mouse.click((await G(() => __game.worldToScreen(5, 0, 0))).x, (await G(() => __game.worldToScreen(5, 0, 0))).y);
  // 2c) kotva opravdu padá: výška klesá se zrychlením a úder přijde až po dopadu
  await G(() => { __game.state.timeScale = 0.15; __game.spawnOtter().root.position.x = 0.6; });
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'react')", null, { timeout: 20000 });
  const ys = [];
  for (let i = 0; i < 70; i++) { ys.push(await G(() => { const a = __game.state.firing[0]?.parts.find((q) => q.obj.userData.partId === 'anvil'); return a ? a.obj.userData.probe() : null; })); await p.waitForTimeout(90); }
  const fall = ys.filter((y) => y !== null && y < 2.0 && y > 0.3);
  check(fall.length >= 4 && fall.every((y, i) => i === 0 || y < fall[i - 1]), `kotva padá (výšky ${fall.map((y) => y.toFixed(2)).join(' > ')})`);
  await G(() => { __game.state.timeScale = 1; });
  await p.waitForFunction('__game.state.otters.length === 0 && __game.state.firing.length === 0', null, { timeout: 20000 });
  check((await G(() => __game.state.caught)) === 1, 'kotva + pružina = 2 údery = vydra omdlela');
  await p.waitForTimeout(100);
  check((await G(() => __game.state.parts.find((q) => q.userData.partId === 'anvil').userData.probe())) === 2, 'kotva je po spuštění zase nahoře na laně (nerozpadla se)');

  // 2d) nášlapná deska + síť
  await G(() => { __game.clearParts(); });
  await tool('plate');
  await p.mouse.click((await G(() => __game.worldToScreen(-5, 0, 0))).x, (await G(() => __game.worldToScreen(-5, 0, 0))).y);
  await tool('net');
  await p.mouse.click((await G(() => __game.worldToScreen(-2, 0, 0))).x, (await G(() => __game.worldToScreen(-2, 0, 0))).y);
  check((await G(() => __game.state.parts.map((q) => q.userData.partId).join())) === 'plate,net', 'deska i síť jdou položit');
  await G(() => { __game.state.timeScale = 1; __game.spawnOtter().root.position.x = -6.5; });
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'react' && o.mode === 'flinch')", null, { timeout: 15000 });
  check(true, 'nášlapná deska se spustila šlápnutím (bez návnady)');
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'walk' && o.hits === 1)", null, { timeout: 15000 });
  check(await G(() => __game.state.parts.map((q) => q.userData.partId).join() === 'plate,net'), 'deska zůstala na místě (znovu se natáhne), síť čeká');
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'react' && o.mode === 'scream')", null, { timeout: 15000 });
  await p.waitForFunction("__game.state.otters.some(o => o.hits === 2)", null, { timeout: 15000 });
  check(true, 'deska (1) + síť (1) = 2 údery');
  await p.waitForFunction('__game.state.otters.length === 0 && __game.state.firing.length === 0', null, { timeout: 25000 });
  check((await G(() => __game.state.caught)) === 2, 'vydra s deskou a sítí omdlela');
  await G(() => { __game.restart(); });

  // 3) jeden úder nestačí: vydra se na 1 s zastaví, ale vydrží a jde dál -> projde koncem = prohra
  await G(() => { __game.state.timeScale = 0; }); await p.click('#start'); await G(() => { __game.state.nextSpawn = 9999; });
  const c0 = await G(() => [__game.state.caught, __game.state.coins]);
  await G(() => { __game.state.timeScale = 1; __game.placePart('anvil', -3, 0); __game.spawnOtter().root.position.x = -1.5; });
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'react')", null, { timeout: 10000 });
  const stopT = await G(() => performance.now());
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'walk' && o.triggered)", null, { timeout: 10000 });
  const stopped = (await G(() => performance.now())) - stopT;
  check(stopped > 700 && stopped < 4500, `vydra s 1 úderem se zastavila asi na ${Math.round(stopped)} ms a pak šla dál`);
  check(await G((c) => __game.state.otters[0].hits === 1 && __game.state.caught === c[0] && __game.state.coins === c[1], c0), 'jeden úder: vydra neomdlela a nejsou za ni penízky');
  await G(() => { __game.state.timeScale = 12; });
  await p.waitForFunction("__game.state.status === 'over'", null, { timeout: 20000 });
  check(true, 'vydra, kterou past nepřemohla, projde koncem = prohra');
  await p.click('#again'); check(await G(() => __game.state.status === 'idle' && __game.state.caught === 0), 'Hrát znovu resetuje hru');

  // 4) past se spustí vždy, ať jsou díly (aspoň 2) poskládané jakkoli
  await G(() => { __game.config.otters = 999; __game.state.timeScale = 0; });   // čas stojí, ať se mezitím nespawnuje další vydra
  await p.click('#start'); await G(() => { __game.state.timeScale = 10; __game.state.nextSpawn = 9999; });
  const ids = ['anvil', 'ball', 'spring', 'barrel'];
  for (let i = 0; i < 8; i++) {
    const before = await G(() => __game.state.caught);
    await G((ids2) => {
      __game.clearParts();
      for (let k = 0; k < 2 + Math.floor(Math.random() * 5); k++) __game.placePart(ids2[Math.floor(Math.random() * 4)], -8 + Math.random() * 16, (Math.random() - 0.5) * 1.2);
      __game.spawnOtter().root.position.x = __game.getBait().position.x - 3;
    }, ids);
    await p.waitForFunction((n) => __game.state.caught === n + 1, before, { timeout: 15000 }).catch(() => {});
    check((await G(() => __game.state.caught)) === before + 1, `náhodná past č. ${i + 1} (2+ díly) vydru přemohla`);
    await p.waitForFunction('__game.state.otters.length === 0 && __game.state.firing.length === 0', null, { timeout: 15000 });
  }

  // 4b) kolo má jen 3 vydry: po zastavení všech tří hráč vyhrává
  await G(() => { __game.config.otters = 3; __game.restart(); __game.state.timeScale = 0; });
  await p.click('#start'); await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 10; });
  for (let i = 0; i < 3; i++) {
    await G((i) => { if (i === 0) { __game.placePart('ball', 0, 0); __game.placePart('barrel', 2, 0); } __game.spawnOtter().root.position.x = -3; }, i);
    await p.waitForFunction((n) => __game.state.caught === n + 1, i, { timeout: 15000 });
    await p.waitForFunction('__game.state.otters.length === 0', null, { timeout: 15000 });
  }
  await p.waitForFunction("__game.state.status === 'won'", null, { timeout: 5000 });
  check(await G(() => __game.state.spawned === 3 && __game.state.caught === 3), 'po 3 zastavených vydrách hráč vyhrál');
  check((await G(() => __game.state.parts.length)) === 2, 'tytéž dvě pasti zvládly všechny 3 vydry za sebou (nerozpadly se)');
  await p.screenshot({ path: path.join(out, 'hra-7-vyhra.png') });
  await p.click('#againWon');
  await G(() => { __game.state.timeScale = 1; __game.config.otters = 3; });
  await p.click('#start'); await G(() => { __game.state.timeScale = 0; __game.state.nextSpawn = 0; __game.state.timeScale = 20; });
  await p.waitForFunction('__game.state.spawned === 3', null, { timeout: 60000 }).catch(() => {});
  check(await G(() => __game.state.spawned <= 3), 'hra nevypustí víc než 3 vydry');
  await G(() => { __game.restart(); });

  // 4c) level 2: vydry vydrží o úder víc (3), takže dva díly už nestačí
  check(await G(() => __game.state.level === 2 && __game.lifeFor(1) === 2 && __game.lifeFor(2) === 3 && __game.lifeFor(5) === 6), 'po výhře je level 2 a životy vyder rostou (2, 3, … 6 v levelu 5)');
  check(await G(() => __game.state.world.id === 'kitchen'), 'další level se odehrává jinde: level 2 = kuchyně');
  await G(() => { __game.state.timeScale = 0; }); await p.click('#start'); await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 10; });
  await G(() => { __game.clearParts(); __game.placePart('ball', -2, 0); __game.placePart('barrel', 3, 0); __game.spawnOtter().root.position.x = -3; });
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'walk' && o.triggered)", null, { timeout: 20000 });
  check(await G(() => __game.state.otters[0].need === 3 && __game.state.otters[0].hits === 2), 'level 2: dva údery nestačí (3 potřeba), vydra vydrží');
  await G(() => { __game.state.otters.forEach((o) => { o.root.position.x = 9; }); });
  await p.waitForFunction("__game.state.status === 'over'", null, { timeout: 20000 });
  await G(() => { __game.restart(); __game.state.timeScale = 0; }); await p.click('#start'); await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 10; });
  const cl = await G(() => __game.state.caught);
  await G(() => { __game.placePart('ball', -2, 0); __game.placePart('barrel', 3, 0); __game.placePart('anvil', -5, 0); __game.spawnOtter().root.position.x = -3; });
  await p.waitForFunction((n) => __game.state.caught === n + 1, cl, { timeout: 30000 });
  check(true, 'level 2: tři díly = tři údery = vydra omdlela');
  await G(() => { __game.state.timeScale = 1; __game.restart(); });

  // 4d) granát: po výbuchu vydra odletí (i když by jinak vydržela víc úderů) a granát se znovu objeví
  await G(() => { __game.state.timeScale = 0; }); await p.click('#start'); await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 10; });
  const cg = await G(() => [__game.state.caught, __game.state.coins]);
  await G(() => { __game.clearParts(); __game.placePart('grenade', 0.2, 0); __game.placePart('grenade', 2.0, 0); __game.spawnOtter().root.position.x = -3; });
  await G(() => { __game.state.timeScale = 0.2; });
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'fly')", null, { timeout: 60000 });
  await p.screenshot({ path: path.join(out, 'hra-13-granat.png') });
  check((await G(() => __game.state.craters.length)) === 1, 'výbuch granátu udělal do země kráter');
  check(await G(() => { const x = __game.state.craters[0].x; return Math.abs(x - 0.2) < 0.05 || Math.abs(x - 2.0) < 0.05; }), 'díra je tam, kde granát leží (ne u vydry)');
  check(await G((c) => __game.state.otters[0].hits < __game.state.otters[0].need && __game.state.caught === c[0] + 1 && __game.state.coins === c[1] + 100, cg), 'granát: vydra odletěla (1 úder by jinak nestačil) a je za ni 100 penízků');
  const y0 = await G(() => __game.state.otters[0].root.position.y);
  await p.waitForTimeout(400); const y1 = await G(() => __game.state.otters[0]?.root.position.y ?? 0);
  check(y1 !== y0, 'vydra letí vzduchem');
  await G(() => { __game.state.timeScale = 10; });
  await p.waitForFunction('__game.state.otters.length === 0 && __game.state.firing.length === 0', null, { timeout: 60000 });
  check(await G(() => { const gr = __game.state.parts[0]; return __game.state.parts.length === 2 && gr.userData.partId === 'grenade' && !gr.userData.busy && gr.children[0].visible; }), 'granát se po výbuchu znovu objevil (past se nerozpadla)');
  check((await G(() => __game.state.craters.length)) === 1, 'kráter po výbuchu zůstává na cestě');
  // dva granáty v jedné pasti: první udělá díru, druhý ji zvětší o 5 cm (0,125 jednotky)
  check(await G(() => { const h = __game.state.craters[0]; return h.n === 2 && Math.abs(h.r - 35 / 40) < 1e-9; }), 'dva výbuchy: díra má 35 cm místo 30 cm (o 5 cm víc), pořád je jedna');
  await p.waitForFunction('__game.state.otters.length === 0 && __game.state.firing.length === 0', null, { timeout: 60000 });
  const cf = await G(() => [__game.state.caught, __game.state.coins]);
  await G(() => { __game.clearParts(); const h = __game.state.craters[0]; __game.spawnOtter().root.position.x = h.x - 3; });
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'fall')", null, { timeout: 60000 });
  check(await G((c) => __game.state.caught === c[0] + 1 && __game.state.coins === c[1] + 100, cf), 'vydra spadla do díry: je zastavená a je za ni 100 penízků');
  await p.waitForFunction('__game.state.otters.length === 0', null, { timeout: 60000 });
  await p.screenshot({ path: path.join(out, 'hra-14-kraty.png') });
  await G(() => { __game.restart(); });
  check((await G(() => __game.state.craters.length)) === 0, 'nové kolo kráter zase uklidí');

  // 4e) granát daleko za návnadou: vydru neodhodí (mimo dosah), udělá jen díru na svém místě, do které pak vydra spadne
  await G(() => { __game.state.timeScale = 0; }); await p.click('#start'); await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 10; });
  const ce = await G(() => [__game.state.caught, __game.state.coins]);
  await G(() => { __game.clearParts(); __game.placePart('grenade', 6, 0); __game.spawnOtter().root.position.x = -3; });
  check(await G(() => { const g = __game.state.parts[0]; return g.userData.range && g.userData.range.material.color.getHex() === 0xff5252; }), 'výbušnina mimo dosah vydry má červený kruh dosahu (ukáže, že by nezabrala)');
  await p.waitForFunction('__game.state.craters.length === 1', null, { timeout: 60000 });
  check(await G(() => Math.abs(__game.state.craters[0].x - 6) < 0.05), 'vzdálený granát udělal díru na svém místě (x = 6)');
  check(await G((c) => __game.state.caught === c[0] && !__game.state.otters.some((o) => o.state === 'fly'), ce), 'vydra mimo dosah výbuchu neodletěla');
  await p.waitForFunction("__game.state.otters.some(o => o.state === 'fall')", null, { timeout: 60000 });
  check(await G((c) => __game.state.caught === c[0] + 1 && __game.state.coins === c[1] + 100, ce), 'vydra došla k díře za návnadou a spadla do ní');
  await p.waitForFunction('__game.state.otters.length === 0', null, { timeout: 60000 });
  await G(() => { __game.restart(); });


  // 4e2) všímavá vydra: pasti si všimne, nášlapnou desku přeskočí a první úder vykryje (běžné testy ji vypínají: notice.chance = 0)
  await G(() => { __game.restart(); __game.state.timeScale = 0; }); await p.click('#start');
  await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 5; __game.clearParts(); __game.placePart('plate', -1, 0); __game.placePart('ball', -5, 0); const o = __game.spawnOtter(); o.root.position.x = -3; o.sharp = true; });
  await p.waitForFunction("__game.state.otters.some(o => o.noticed)", null, { timeout: 30000 });
  check(await G(() => __game.state.otters[0].guard === true), 'všímavá vydra si všimla pasti (zastavila se a je ve střehu)');
  await p.waitForFunction("__game.state.firing.length === 0 && __game.state.otters[0].triggered && __game.state.otters[0].state === 'walk'", null, { timeout: 40000 });
  check(await G(() => __game.state.otters[0].hits === 0 && __game.state.otters[0].guard === false), 'nášlapnou desku přeskočila a úder koule vykryla (0 úderů)');
  await G(() => { __game.restart(); });

  // 4f) všech 30 nových pastí z dat: každá se položí, spustí a dá správný počet úderů (blast: odhodí vydru)
  await G(() => { window.__mh = 0; setInterval(() => { const o = __game.state.otters[0]; if (o) window.__mh = Math.max(window.__mh, o.hits); }, 30); });
  const newDefs = await G(() => __game.partDefs.filter((d) => d.kind));
  check(newDefs.length >= 130, `v datech je ${newDefs.length} pastí z dat (aspoň 130)`);
  for (const d of newDefs) {
    await G(() => { __game.restart(); __game.state.timeScale = 0; }); await p.click('#start');
    await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 5; window.__mh = 0; __game.clearParts(); });
    const px = d.blast ? 0.8 : -1;
    await G(([id, x]) => { __game.placePart(id, x, 0); __game.spawnOtter().root.position.x = -3; }, [d.id, px]);
    await p.waitForFunction(d.blast ? '__game.state.caught >= 1' : `window.__mh >= ${d.hits}`, null, { timeout: 40000 }).catch(() => {});
    const ok = await G((dd) => dd.blast ? __game.state.caught >= 1 : window.__mh === dd.hits, d);
    check(ok, `past „${d.name}“ (${d.kind}${d.step ? ', nášlapná' : ''}): ${d.blast ? 'odhodila vydru' : d.hits + ' úder(y)'}`);
    await p.waitForFunction('__game.state.firing.length === 0', null, { timeout: 30000 }).catch(() => {});
  }
  await G(() => { __game.restart(); __game.clearParts(); __game.state.timeScale = 1; });
  await G((ids) => { ids.forEach((id, i) => __game.placePart(id, -9 + (i % 15) * 1.25, i < 15 ? -0.5 : 0.5)); }, newDefs.slice(0, 30).map((d) => d.id));
  await p.screenshot({ path: path.join(out, 'hra-6-pasti.png') });
  await G(() => { __game.clearParts(); });

  // 4g) pasti mohou přilétnout odkudkoli (i mimo pěšinku) a fungují stejně
  for (const [id, x, z, hits] of [['ball', 2, 4, 1], ['rocket', 6, -4, 2], ['catapult', -6, 4.5, 2], ['anvil', 3, -3, 1], ['arrow', -5, -4, 1]]) {
    await G(() => { __game.restart(); __game.state.timeScale = 0; }); await p.click('#start');
    await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 5; window.__mh = 0; __game.clearParts(); });
    await G(([i, xx, zz]) => { __game.placePart(i, xx, zz); __game.spawnOtter().root.position.x = -3; }, [id, x, z]);
    await p.waitForFunction(`window.__mh >= ${hits}`, null, { timeout: 40000 }).catch(() => {});
    check(await G((h) => window.__mh === h, hits), `past „${id}“ položená mimo pěšinku (z = ${z}) dopadla na vydru: ${hits} úder(y)`);
  }
  // 4h) světy: každý level jinde, prostředí mění pasti
  check(await G(() => __game.worlds.length >= 8 && new Set(__game.worlds.map((w) => w.id)).size === __game.worlds.length), 'je aspoň 8 různých světů');
  const timing = {};
  for (const w of await G(() => __game.worlds.map((q) => q.id))) {
    timing[w] = await G((id) => { __game.restart(); __game.setWorld(id); __game.clearParts();
      const s = __game.placePart('sled', -6, 0), pi = __game.placePart('piano', -3, 0), sp = __game.placePart('catapult', 3, 0);
      return { world: __game.state.world.id, slide: s.userData.impact({ dist: 8 }), drop: pi.userData.impact({ dist: 0 }), lob: sp.userData.impact({ dist: 4 }) }; }, w);
    check(timing[w].world === w, `svět „${w}“ se postaví`);
    await G(() => { __game.placePart('anvil', -5, 3); __game.placePart('rocket', 6, -3); __game.placePart('sled', -7, -2.5); });
    await p.waitForTimeout(150); await p.screenshot({ path: path.join(out, `svet-${w}.png`) });
  }
  check(timing.arctic.slide < timing.garden.slide && timing.desert.slide > timing.garden.slide && timing.kitchen.slide < timing.garden.slide, 'prostředí: na ledě a v mastné kuchyni klouzání zrychlí, v písku zpomalí');
  check(timing.moon.drop > timing.garden.drop && timing.sea.drop > timing.garden.drop && timing.volcano.drop < timing.garden.drop, 'prostředí: na Měsíci a pod vodou padá past pomalu, u sopky rychleji');
  check(timing.moon.lob > timing.garden.lob, 'prostředí: na Měsíci jsou oblouky delší');
  await G(() => { __game.restart(); });
  check(await G(() => __game.state.world.id === __game.worlds[(__game.state.level - 1) % __game.worlds.length].id), 'po restartu je svět podle levelu');

  // 4i) vydra se na hrozbu nejdřív podívá a pak se rozkřičí (i zvukově): pohled → křik → úder
  await G(() => { __game.restart(); __game.state.timeScale = 0; }); await p.click('#start');
  await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 1; __game.sfx.log.length = 0; __game.clearParts(); __game.placePart('piano', -1, 0); __game.spawnOtter().root.position.x = 0.9; });
  await p.waitForFunction("__game.state.otters[0] && __game.state.otters[0].state === 'react'", null, { timeout: 20000 });
  await p.waitForTimeout(150);
  check(await G(() => { const o = __game.state.otters[0]; return o.state === 'react' && !o.voiced && o.lookMode === 'up' && Math.abs(o.ud.head.rotation.x - 1.15) > 0.05; }), 'vydra se nejdřív podívá (zvedne hlavu k padajícímu pianu) a ještě nekřičí');
  check(await G(() => !__game.sfx.log.some((s) => s.name === 'scream' || s.name === 'thud')), 'během pohledu ještě není slyšet křik ani úder');
  await p.waitForFunction("__game.sfx.log.some(s => s.name === 'thud')", null, { timeout: 30000 });
  const order = await G(() => __game.sfx.log.map((s) => s.name));
  check(order.indexOf('gasp') >= 0 && order.indexOf('gasp') < order.indexOf('scream') && order.indexOf('scream') < order.indexOf('thud'), 'pořadí zvuků: nádech/pohled → křik → úder (' + order.join(' → ') + ')');
  check(await G(() => __game.sfx.log.find((s) => s.name === 'scream').otterT >= __game.config.look.time - 0.01), 'křik začne až po pohledu (config.look.time)');
  // díra: vydra se na ni podívá dřív, než do ní spadne
  await G(() => { __game.restart(); __game.state.timeScale = 0; }); await p.click('#start');
  await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 3; __game.sfx.log.length = 0; __game.clearParts(); __game.placePart('grenade', 5, 0); __game.spawnOtter().root.position.x = -3; });
  await p.waitForFunction("__game.sfx.log.some(s => s.name === 'fall')", null, { timeout: 60000 });
  const o2 = await G(() => __game.sfx.log.map((s) => s.name));
  check(o2.indexOf('gasp', o2.indexOf('boom')) > o2.indexOf('boom') && o2.lastIndexOf('gasp') < o2.indexOf('fall'), 'u díry se vydra nejdřív zastaví a podívá, pak padá se zvukem (' + o2.join(' → ') + ')');
  await G(() => { __game.restart(); });

  // 4j) limit použití: každá past jen 5×, pak se zamkne, dokud level nestačí (config.uses)
  await G(() => { __game.config.uses.limit = 5; __game.config.uses.renewLevels = 2; __game.state.uses = {}; __game.state.level = 3; __game.restart(); __game.state.timeScale = 0; }); await p.click('#start');
  for (let i = 1; i <= 5; i++) {
    await G(() => { __game.restart(); __game.state.timeScale = 0; }); await p.click('#start');
    await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 6; __game.clearParts(); __game.placePart('bowling', -1, 0); __game.spawnOtter().root.position.x = -3; });
    await p.waitForFunction(`(__game.uses().bowling?.n || 0) >= ${i} && __game.state.firing.length === 0`, null, { timeout: 40000 });
  }
  check(await G(() => __game.uses().bowling.n === 5 && __game.isSpent('bowling')), 'bowlingová koule byla použita 5× a je vyčerpaná');
  check(await G(() => __game.state.parts.length === 0), 'vyčerpaná past po posledním použití zmizí z hřiště');
  check(await G(() => __game.placePart('bowling', 0, 0) === null), 'vyčerpanou past už nejde položit');
  await G(() => { __game.restart(); });
  await p.click('.tab[data-cat="roll"]');
  check(await G(() => document.querySelector('.tool[data-id="bowling"]').disabled && document.querySelector('.tool[data-id="bowling"] .uses').textContent.includes('od lvl 5')), 'v liště je past zamčená s informací, od kterého levelu se obnoví');
  check(await G(() => !__game.isSpent('anvil') && __game.placePart('anvil', -2, 0) !== null), 'ostatní pasti jsou stále k dispozici');
  await G(() => { __game.state.level = 4; __game.restart(); });
  check(await G(() => __game.isSpent('bowling')), 'level 4 ještě nestačí (obnoví se od levelu 5)');
  await G(() => { __game.state.level = 5; __game.restart(); });
  check(await G(() => !__game.isSpent('bowling') && __game.uses().bowling.n === 0 && __game.placePart('bowling', 0, 0) !== null), 'od levelu 5 limit vyprší a past je zase k dispozici');
  await G(() => { __game.config.uses.limit = 1e9; __game.state.level = 2; __game.restart(); });

  // 4k) pomalé prostředí / velká vzdálenost: past se nesmí „zastavit“ dřív, než dorazí k vydře; nášlapná deska se nesmí přeskočit
  await G(() => { __game.state.level = __game.worlds.findIndex((w) => w.id === 'sea') + 1; __game.restart(); __game.state.timeScale = 0; }); await p.click('#start');   // level s vodním světem
  check(await G(() => __game.state.world.id === 'sea'), 'vodní level se odehrává pod vodou (pomalé prostředí)');
  await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 1; __game.clearParts(); __game.placePart('paperplane', -15, 6); __game.spawnOtter().root.position.x = 0.9; });
  await p.waitForFunction("__game.state.firing.length > 0", null, { timeout: 20000 });
  check(await G(() => { const f = __game.state.firing[0], o = __game.state.otters[0]; return f.rearmAt >= Math.max(...o.hitPlan.map((h) => h.t)) + 0.5; }), 'pomalá vzdálená past se znovu natáhne až po dopadu (ne uprostřed letu)');
  await G(() => { __game.state.level = 2; __game.restart(); __game.state.timeScale = 0; }); await p.click('#start');
  await G(() => { __game.state.nextSpawn = 9999; __game.state.timeScale = 10; window.__mh = 0; __game.clearParts(); __game.placePart('plate', -1, 0); __game.spawnOtter().root.position.x = -3; });
  await p.waitForFunction('window.__mh >= 1', null, { timeout: 30000 }).catch(() => {});
  check(await G(() => window.__mh === 1), 'nášlapná deska se nepřeskočí ani při velkém skoku snímku (rychlý čas)');
  await G(() => { __game.restart(); });

  // 4l) zábavné pozadí: každý svět má vlastní místo, odkud vydry vylézají, a herce v kostýmech (žongléři, tanečníci…); jeden občas prdne
  check(await G(() => __game.worlds.some((w) => w.id === 'circus' && w.spawn.prop === 'spawn_tent') && __game.worlds.find((w) => w.id === 'kitchen').spawn.prop === 'spawn_oven'), 'v kuchyni vylézají vydry z trouby, v cirkusu ze stanu');
  for (const id of await G(() => __game.worlds.map((w) => w.id))) {
    await G((i) => { __game.restart(); __game.setWorld(i); }, id);
    check(await G(() => { const a = __game.actors(); return a.length >= 3 && a.some((q) => q.farter) && a.some((q) => q.act === 'juggle'); }), `svět „${id}“ má herce v pozadí (žongléra a jednoho prdícího)`);
  }
  await G(() => { __game.restart(); __game.setWorld('circus'); __game.state.timeScale = 1; __game.sfx.log.length = 0; });
  check(await G(() => __game.actors().filter((q) => q.act === 'juggle' && q.skin === 'clown').length >= 3 && __game.actors().every((q) => q.skin === 'clown')), 'v cirkusu jsou vydry převlečené za klauny a žonglují s kužely');
  const jx = await G(() => __game.actors().find((q) => q.act === 'juggle').things.map((it) => it.position.y).join());
  await p.waitForTimeout(400);
  check((await G(() => __game.actors().find((q) => q.act === 'juggle').things.map((it) => it.position.y).join())) !== jx, 'kužely ve vzduchu se pohybují (žonglování)');
  await G(() => { __game.actorFart(); });
  check(await G(() => __game.sfx.log.some((s) => s.name === 'fart')), 'jedna z vyder prdne (zvuk) a ostatní reagují');
  check(await G(() => __game.sfx.log.some((s) => s.name === 'speak' && s.syl >= 2)), 'bublinky vyder se čtou nahlas (vysoký rychlý hlas)');
  await G(() => { __game.state.timeScale = 0; __game.restart(); }); await p.click('#start');
  await G(() => { __game.state.nextSpawn = 9999; const o = __game.spawnOtter(); window.__em = o; });
  check(await G(() => window.__em.emerge > 0 && window.__em.root.scale.x < 0.3), 'nová vydra vylézá z místa (stanu / trouby): začíná malá a roste');
  await G(() => { __game.state.timeScale = 1; });
  await p.waitForFunction('window.__em.emerge === 0', null, { timeout: 10000 });
  check(await G(() => window.__em.root.scale.x > 1.1), 'vylezená vydra má normální velikost');
  await G(() => { __game.restart(); });

  // 5) obchod: nákup nového vzhledu za penízky
  await G(() => { __game.state.timeScale = 1; });
  const coins = await G(() => __game.state.coins); check(coins >= 800, `po zastavených vydrách je ${coins} penízků`);
  await p.click('#shopBtn'); await p.waitForSelector('#cards .card');
  check((await p.$$('#cards .card')).length === (await G(() => __game.skinCount)) && (await G(() => __game.skinCount)) >= 29, 'v obchodě jsou všechny vzhledy (aspoň 29)');
  await p.screenshot({ path: path.join(out, 'hra-4-obchod.png') });
  await p.click('button[data-skin="scientist"]');
  check(await G(() => __game.state.owned.includes('scientist') && __game.state.coins === __game.state.coins), 'koupený vědec je ve sbírce');
  check((await G(() => __game.state.coins)) === coins - 200, 'nákup stál 200 penízků');
  await p.click('#shopClose');
  // 5b) čepičky v obchodě
  await G(() => { __game.addCoins(2000); __game.state.timeScale = 1; });
  await p.click('#shopBtn'); await p.waitForSelector('#cards .card'); await p.click('button[data-shoptab="hats"]');
  check((await p.$$('#cards .card')).length === (await G(() => __game.hatIds.length)) && (await G(() => __game.hatIds.length)) >= 20, 'v obchodě je záložka Čepičky se všemi čepičkami (aspoň 20)');
  await p.screenshot({ path: path.join(out, 'hra-15-cepicky.png') });
  const c5 = await G(() => __game.state.coins), pr = await G(() => __game.hats.find((h) => h.id === 'crown').price);
  await p.click('button[data-hat="crown"]');
  check(await G((x) => __game.state.hats.includes('crown') && __game.state.coins === x[0] - x[1], [c5, pr]), 'koupená koruna je ve sbírce a stála svou cenu');
  await p.click('#shopClose');
  await G(() => { __game.restart(); });
  check(await G(() => { const o = __game.spawnOtter('classic', 'crown'); return o.hat === 'crown'; }), 'vydra se může objevit s koupenou čepičkou');
  await G(() => { __game.restart(); });
  // 6) všechny vzhledy se dají vykreslit
  await G(() => { __game.addCoins(9000); __game.restart(); __game.state.timeScale = 0.0001; });
  await G(() => { const ids = __game.skinIds; ids.forEach((s) => __game.buy(s));
    ids.forEach((s, i) => { const o = __game.spawnOtter(s); o.root.position.x = -10 + (i % 15) * 1.45; o.root.position.z = i < 15 ? -0.1 : 0.1; o.speed = 0; o.triggered = true; }); });
  check(await G(() => __game.state.otters.map((o) => o.skin).join() === __game.skinIds.join() && __game.skinIds.length >= 29), 'všech 29 vzhledů jde vytvořit ve hře');
  await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, 'hra-5-vzhledy.png') });

  check(errors.length === 0, 'žádné chyby v konzoli' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await b.close(); srv.close(); console.log(failed ? `\n${failed} testů selhalo` : '\nVše prošlo'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
