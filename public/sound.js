// The office music and its sounds, played by the browser from code: no audio files.
let on = true, ctx = null, out = null, music = null, timer = 0, next = 0, bar = 0;
try { on = localStorage.getItem('sound') !== 'off'; } catch { }
export const soundOn = () => on;
export const playing = () => on && ctx?.state === 'running';
const hz = n => 440 * 2 ** ((n - 69) / 12), BEAT = 60 / 74;
const CHORDS = [[50, 60, 65, 69, 76], [55, 59, 65, 69, 76], [48, 59, 64, 67, 74], [57, 60, 64, 67, 71], [53, 57, 64, 67, 72], [52, 59, 62, 67, 71], [50, 60, 65, 69, 72], [55, 59, 65, 71, 74]];
const TUNE = [76, 79, 81, 84, 86, 74, 72, 69];
function start() {
  if (ctx) return; ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
  music = ctx.createGain(); music.gain.value = .5; const warm = ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 2100; music.connect(warm).connect(out);
  next = ctx.currentTime + .15; timer = setInterval(fill, 400); fill();
}
function note(f, t, len, vol, type = 'sine', to = music) {
  const o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; o.frequency.value = f; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(vol, t + .012); v.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(v).connect(to); o.start(t); o.stop(t + len + .05); return o;
}
let hiss; function noise(t, len, vol, freq, type = 'highpass') {
  if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), v = ctx.createGain(); s.buffer = hiss; f.type = type; f.frequency.value = freq; v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.0005, t + len); s.connect(f).connect(v).connect(music); s.start(t, Math.random() * .5, len + .02);
}
function fill() { // stay a few bars ahead, so a tab in the background doesn't stutter
  if (!ctx || ctx.state !== 'running') return; if (next < ctx.currentTime) next = ctx.currentTime + .1;
  while (next < ctx.currentTime + 8) { playBar(next, bar++); next += BEAT * 4; }
}
function playBar(t, n) {
  const c = CHORDS[n % CHORDS.length], swing = BEAT * .58, quiet = n % 16 > 12;
  c.slice(1).forEach((m, i) => { for (const [at, v] of [[0, .085], [BEAT * 2 + swing, .05]]) { const s = t + at + i * .018; note(hz(m), s, BEAT * 2.6, v, 'triangle'); note(hz(m) * 2.002, s, BEAT * .9, v * .22); } });
  note(hz(c[0] - 12), t, BEAT * 1.6, .26); note(hz(c[0] - 12), t + BEAT * 2 + swing, BEAT * 1.1, .18);
  if (!quiet) {
    for (const b of [0, 2.58]) { const o = note(105, t + b * BEAT, .22, .4); o.frequency.exponentialRampToValueAtTime(44, t + b * BEAT + .12); }
    for (const b of [1, 3]) noise(t + b * BEAT, .13, .11, 1500, 'bandpass');
    for (let b = 0; b < 4; b++) { noise(t + b * BEAT, .035, .035, 6500); noise(t + b * BEAT + swing, .03, .02, 6500); }
  }
  for (let i = 0; i < 5; i++) noise(t + Math.random() * BEAT * 4, .006, .02 + Math.random() * .03, 2500); // vinyl crackle
  let last = -1; if (n % 4 !== 3) for (const b of [.5, 1.58, 2, 3.08]) if (Math.random() < .42) { const m = TUNE[Math.floor(Math.random() * TUNE.length)]; if (m !== last) note(hz(m), t + b * BEAT, BEAT * 1.5, .055, 'triangle'); last = m; }
}
export const duck = d => { if (ctx) music.gain.linearRampToValueAtTime(d ? .06 : .5, ctx.currentTime + .4); }; // quiet music while someone speaks
export function ring(kind) { // hand up, finished, or someone coming out of the elevator
  if (!playing()) return; const t = ctx.currentTime + .02;
  for (const [n, at, v] of { hand: [[79, 0, .2], [84, .14, .22], [88, .28, .2]], done: [[84, 0, .1], [79, .16, .09]], arrive: [[91, 0, .07]], coin: [[88, 0, .1], [93, .08, .12]], level: [[72, 0, .14], [76, .1, .14], [79, .2, .14], [84, .3, .18]], leave: [[74, 0, .1], [67, .2, .1]], pet: [[96, 0, .06], [98, .1, .06]], alarm: [0, 1, 2].flatMap(i => [[69, i * .7, .16], [76, i * .7 + .35, .16]]) }[kind]) { note(hz(n), t + at, 1.1, v, 'sine', out); note(hz(n) * 2.76, t + at, .25, v * .25, 'sine', out); }
}
export function toggleSound() {
  on = !on; try { localStorage.setItem('sound', on ? 'on' : 'off'); } catch { }
  if (on) { start(); ctx.resume().then(fill); } else ctx?.suspend(); return on;
}
// Browsers allow sound only after your first click or key press.
const wake = () => { if (on) { start(); ctx.resume().then(fill); } };
addEventListener('pointerdown', wake, { once: true, capture: true }); addEventListener('keydown', wake, { once: true, capture: true });
