// Kontrola dat v repozitáři (data/*.json). Spuštění: node tests/validate-data.cjs
const fs = require('fs'), path = require('path');
const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let bad = 0; const fail = (m) => { console.log('FAIL ' + m); bad++; };
const config = read('data/config.json'), skins = read('data/skins.json'), parts = read('data/parts.json');

if (!(config.reward > 0)) fail('config.reward musí být kladné');
if (!(config.path.end > config.path.start)) fail('config.path.end musí být za start');
for (const k of ['scream', 'fakeFaint', 'faint']) if (!(config[k] > 0)) fail(`config.${k} musí být kladné`);
if (!(config.otters >= 1)) fail('config.otters (počet vyder v kole) musí být alespoň 1');
if (!(config.life.base >= 1) || !(config.life.perLevel >= 0)) fail('config.life: base musí být >= 1 a perLevel >= 0');
if (!(config.crater.unitCm > 0) || !(config.crater.startCm > 0) || !(config.crater.growCm >= 0)) fail('config.crater: unitCm > 0, startCm > 0, growCm >= 0');
if (!(config.spawn.interval > 0)) fail('spawn.interval musí být kladný');
if (config.speed.max < config.speed.base) fail('speed.max nesmí být menší než base');

const ids = (a) => a.map((x) => x.id);
for (const [name, list] of [['skins', skins], ['parts', parts]]) {
  if (new Set(ids(list)).size !== list.length) fail(`${name}: duplicitní id`);
  for (const x of list) if (!x.id || !x.name) fail(`${name}: položka bez id/name: ${JSON.stringify(x)}`);
}
if (skins[0].id !== 'classic' || skins[0].price !== 0) fail('první vzhled musí být zdarma (classic), hráč s ním začíná');
for (const s of skins) {
  if (!(s.price >= 0)) fail(`skin ${s.id}: neplatná cena`);
  if (s.look) {
    if (!/^#[0-9a-f]{6}$/i.test(s.look.coat || '')) fail(`skin ${s.id}: look.coat musí být #rrggbb`);
    if (!Array.isArray(s.look.items) || !s.look.items.length) fail(`skin ${s.id}: look.items je prázdné`);
    for (const it of s.look.items || []) {
      if (!['head', 'body'].includes(it.on)) fail(`skin ${s.id}: item.on musí být head/body`);
      if (!['sphere', 'cone', 'cylinder', 'box', 'torus', 'ring'].includes(it.shape)) fail(`skin ${s.id}: neznámý tvar ${it.shape}`);
      if (!/^#[0-9a-f]{6}$/i.test(it.color || '')) fail(`skin ${s.id}: item.color`);
      if (!Array.isArray(it.pos) || it.pos.length !== 3 || !it.pos.every(Number.isFinite)) fail(`skin ${s.id}: item.pos`);
      const need = { sphere: 1, cone: 2, cylinder: 3, box: 3, torus: 2, ring: 2 }[it.shape];
      if (!Array.isArray(it.size) || it.size.length !== need || !it.size.every(Number.isFinite)) fail(`skin ${s.id}: item.size (${it.shape} chce ${need} čísla)`);
    }
  } else if (s.id !== 'classic' && !src('js/otter.js').includes(`skin === '${s.id}'`)) fail(`skin ${s.id} nemá ani look, ani kód v js/otter.js`);
}
const partsCode = src('js/parts.js');
const KINDS = { drop: 0, roll: 0, lob: 0, fly: 0, blast: 0, step: 0 }, SIZES = { sphere: 1, cone: 2, cylinder: 3, box: 3, torus: 2 };
const checkItems = (id, list, label) => { for (const it of list || []) {
  if (!SIZES[it.shape]) fail(`díl ${id}: neznámý tvar ${it.shape} (${label})`);
  else if (!Array.isArray(it.size) || it.size.length !== SIZES[it.shape] || !it.size.every(Number.isFinite)) fail(`díl ${id}: ${it.shape} chce ${SIZES[it.shape]} čísla size (${label})`);
  if (!/^#[0-9a-f]{6}$/i.test(it.color || '')) fail(`díl ${id}: color (${label})`);
  if (!Array.isArray(it.pos) || it.pos.length !== 3 || !it.pos.every(Number.isFinite)) fail(`díl ${id}: pos (${label})`);
} };
for (const p of parts) {
  if (!p.fixed && !['drop', 'roll', 'slide', 'lob', 'fly', 'blast', 'step'].includes(p.cat)) fail(`díl ${p.id}: neplatná kategorie cat`);
  if (p.kind) {
    if (!(p.kind in KINDS)) fail(`díl ${p.id}: neznámý druh pohybu ${p.kind}`);
    if (!p.items || !p.items.length) fail(`díl ${p.id}: chybí items`);
    checkItems(p.id, p.items, 'items'); checkItems(p.id, p.base, 'base');
    if (p.kind === 'step' && (!p.step || !['pop', 'snap', 'swing'].includes(p.params?.mech))) fail(`díl ${p.id}: nášlapný díl potřebuje step:true a params.mech pop/snap/swing`);
    if (p.kind === 'blast' && !(p.blast && p.radius > 0)) fail(`díl ${p.id}: výbušnina potřebuje blast:true a radius`);
  } else if (!new RegExp(`\\b${p.id}\\s*\\(\\)\\s*\\{`).test(partsCode)) fail(`díl ${p.id} nemá builder v js/parts.js ani kind v datech`);
}
if (parts.filter((p) => !p.fixed).length < 137) fail('očekává se alespoň 137 dílů pasti');
const fixed = parts.filter((p) => p.fixed);
if (fixed.length !== 1 || fixed[0].id !== 'bait') fail('musí existovat právě jedna pevná návnada (bait, fixed)');
if (!(config.bait.x > config.path.start && config.bait.x < config.path.end)) fail('config.bait.x musí ležet na cestě');
for (const p of parts.filter((x) => !x.fixed)) if (!(p.hits >= 1)) fail(`díl ${p.id}: chybí hits (>=1)`);
if (parts.filter((x) => !x.fixed).reduce((n, p) => n + p.hits, 0) < config.life.base) fail('dílů pasti je dohromady méně než config.life.base');
if (parts.filter((p) => !p.fixed).length < 1) fail('musí existovat alespoň jeden díl pasti k pokládání');

if (!(config.uses?.limit >= 1) || !(config.uses?.renewLevels >= 1)) fail('config.uses: limit a renewLevels musí být >= 1');
const hats = read('data/hats.json');
if (hats.length < 20) fail('data/hats.json: aspoň 20 čepiček');
if (new Set(hats.map((h) => h.id)).size !== hats.length) fail('čepičky: duplicitní id');
for (const h of hats) { if (!(h.price > 0)) fail(`čepička ${h.id}: cena`); if (!h.items?.length) fail(`čepička ${h.id}: items`); checkItems(h.id, h.items, 'čepička'); }
const worlds = read('data/worlds.json'), hexRe = /^#[0-9a-f]{6}$/i;
if (!worlds.worlds || worlds.worlds.length < 8) fail('data/worlds.json: aspoň 8 světů');
for (const w of worlds.worlds || []) {
  for (const k of ['sky', 'fog', 'ground', 'back', 'path', 'hedge']) if (!hexRe.test(w[k] || '')) fail(`svět ${w.id}: ${k} musí být #rrggbb`);
  if (!worlds.props[w.spawn?.prop]) fail(`svět ${w.id}: chybí spawn.prop`); if (!w.spawn?.sign) fail(`svět ${w.id}: chybí spawn.sign`);
  if (!(w.crowd || []).length || !w.crowd.some((c) => c.farter)) fail(`svět ${w.id}: chybí herci (crowd) nebo prdící herec`);
  for (const c of w.crowd || []) { if (!skins.some((s) => s.id === c.skin)) fail(`svět ${w.id}: neznámý kostým ${c.skin}`); if (c.hat && !hats.some((h) => h.id === c.hat)) fail(`svět ${w.id}: neznámá čepička ${c.hat}`); if (!['juggle', 'dance', 'wave', 'stir'].includes(c.act)) fail(`svět ${w.id}: neznámá činnost ${c.act}`); }
  for (const d of w.decor) if (!worlds.props[d.prop] || d.at.length !== 3) fail(`svět ${w.id}: kulisa ${d.prop} nemá definici nebo pozici`);
  for (const [k, v] of Object.entries(w.mods || {})) if (!['roll', 'slide', 'gravity', 'lob', 'fly', 'blast'].includes(k) || !(v > 0)) fail(`svět ${w.id}: neplatný modifikátor ${k}`);
}
for (const [name, list] of Object.entries(worlds.props)) checkItems(name, list, 'kulisa');
console.log(bad ? `\n${bad} chyb v datech` : 'Data jsou v pořádku'); process.exit(bad ? 1 : 0);
