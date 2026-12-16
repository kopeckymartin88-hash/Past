// Zvuky hry: všechno se syntetizuje přímo v prohlížeči (Web Audio), žádné soubory. Zvuk se odemkne prvním kliknutím.
// sfx.log si pamatuje, co se přehrálo (pro automatické testy).
export function createSfx() {
  let ctx = null, master = null;
  const sfx = { muted: false, log: [], volume: 0.5 };
  const rec = (name, meta) => { sfx.log.push({ name, ...meta }); if (sfx.log.length > 300) sfx.log.shift(); };
  sfx.unlock = () => {
    try {
      if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC(); master = ctx.createGain(); master.connect(ctx.destination); }
      if (ctx.state === 'suspended') ctx.resume();
    } catch { ctx = null; }
  };
  const ready = () => ctx && !sfx.muted && ctx.state !== 'closed';
  const noise = (dur) => { const b = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * dur)), ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = ctx.createBufferSource(); s.buffer = b; return s; };
  const env = (g, t0, a, peak, hold, rel) => { g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.setValueAtTime(peak, t0 + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + hold + rel); };
  // Křik vydry: pískavý hlas se zlomem výšky, vibrátem, formantem a chraplavým šumem. pitch = výška hlasu, dur = délka.
  sfx.scream = (meta = {}) => {
    const { pitch = 1, dur = 1.0 } = meta; rec('scream', meta);
    if (!ready()) return; const t = ctx.currentTime, out = ctx.createGain(); out.connect(master); env(out, t, 0.03, 0.55 * sfx.volume, dur * 0.6, dur * 0.4);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2.5; f.frequency.setValueAtTime(800, t); f.frequency.linearRampToValueAtTime(1700, t + dur * 0.4); f.frequency.linearRampToValueAtTime(1000, t + dur); f.connect(out);
    for (const [type, mul, det] of [['sawtooth', 1, 0], ['square', 1.005, 9]]) {
      const o = ctx.createOscillator(); o.type = type; o.detune.value = det;
      o.frequency.setValueAtTime(520 * pitch * mul, t); o.frequency.exponentialRampToValueAtTime(1050 * pitch * mul, t + 0.12); o.frequency.linearRampToValueAtTime(880 * pitch * mul, t + dur * 0.6); o.frequency.linearRampToValueAtTime(600 * pitch * mul, t + dur);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 11; lg.gain.value = 35 * pitch; lfo.connect(lg); lg.connect(o.frequency);
      o.connect(f); o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
    }
    const n = noise(dur), nf = ctx.createBiquadFilter(), ng = ctx.createGain(); nf.type = 'bandpass'; nf.frequency.value = 2600; ng.gain.value = 0.25; n.connect(nf); nf.connect(ng); ng.connect(out); n.start(t); n.stop(t + dur);
  };
  sfx.thud = (meta = {}) => {                                  // úder: nízké „bonk“ + klepnutí
    rec('thud', meta); if (!ready()) return; const t = ctx.currentTime, g = ctx.createGain(); g.connect(master); env(g, t, 0.005, 0.8 * sfx.volume, 0.02, 0.22);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.2); o.connect(g); o.start(t); o.stop(t + 0.3);
    const n = noise(0.08), ng = ctx.createGain(); env(ng, t, 0.002, 0.5 * sfx.volume, 0, 0.07); n.connect(ng); ng.connect(master); n.start(t); n.stop(t + 0.1);
  };
  sfx.boom = (meta = {}) => {                                  // výbuch: šum s klesajícím filtrem + hluboký tón
    rec('boom', meta); if (!ready()) return; const t = ctx.currentTime, g = ctx.createGain(); g.connect(master); env(g, t, 0.01, 1.0 * sfx.volume, 0.1, 0.9);
    const n = noise(1.1), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2200, t); lp.frequency.exponentialRampToValueAtTime(90, t + 1.0); n.connect(lp); lp.connect(g); n.start(t); n.stop(t + 1.1);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.8); o.connect(g); o.start(t); o.stop(t + 1.0);
  };
  sfx.fall = (meta = {}) => {                                  // pád do díry: klesající hvizd
    rec('fall', meta); if (!ready()) return; const t = ctx.currentTime, g = ctx.createGain(); g.connect(master); env(g, t, 0.03, 0.4 * sfx.volume, 0.5, 0.45);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(1100, t); o.frequency.exponentialRampToValueAtTime(180, t + 1.0); o.connect(g); o.start(t); o.stop(t + 1.1);
  };
  sfx.ping = (meta = {}) => {                                  // penízky
    rec('ping', meta); if (!ready()) return; const t = ctx.currentTime;
    [880, 1318].forEach((fr, i) => { const g = ctx.createGain(); g.connect(master); env(g, t + i * 0.09, 0.005, 0.35 * sfx.volume, 0.05, 0.25); const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr; o.connect(g); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.4); });
  };
  sfx.gasp = (meta = {}) => {                                  // vydra si něčeho všimla: krátké „hm?“ nádech
    rec('gasp', meta); if (!ready()) return; const t = ctx.currentTime, g = ctx.createGain(); g.connect(master); env(g, t, 0.05, 0.25 * sfx.volume, 0.08, 0.2);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(380, t); o.frequency.linearRampToValueAtTime(520, t + 0.25); o.connect(g); o.start(t); o.stop(t + 0.4);
  };
  return sfx;
}
