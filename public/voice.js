// Talking to the factory. The browser turns speech into text: Chrome and Edge send the sound to Google or Microsoft for that.
import { duck } from './sound.js';
import { plain } from './md.js';
const R = window.SpeechRecognition || window.webkitSpeechRecognition; let on = null;
export const canListen = !!R, canSpeak = 'speechSynthesis' in window, listening = () => !!on;
export const lang = () => { try { return localStorage.getItem('voice') || (/^fr/.test(navigator.language) ? 'fr-FR' : 'en-US'); } catch { return 'en-US'; } }, setLang = l => { try { localStorage.setItem('voice', l); } catch { } };
const WHY = { 'not-allowed': 'The browser blocked the microphone. Click the icon next to the address and allow it.', 'service-not-allowed': 'This browser doesn’t allow voice. Try Chrome or Edge.', 'no-speech': 'I didn’t hear anything.', network: 'Voice needs an internet connection.', 'audio-capture': 'I can’t find a microphone.', 'language-not-supported': 'This browser doesn’t know this language.' };
export function listen({ text, done, long }) { // text(words, final) while you speak, done(all, problem) at the end
  if (!R) { done('', 'This browser can’t listen. Open the factory in Chrome or Edge.'); return () => { }; } if (on) { on.stop(); return () => { }; } hush();
  const r = new R(); let all = '', bad = ''; on = r; r.lang = lang(); r.interimResults = true; r.continuous = !!long; duck(true);
  r.onresult = e => { let live = ''; all = ''; for (const x of e.results) x.isFinal ? all += x[0].transcript : live += x[0].transcript; text?.(all + live, !live); }; r.onerror = e => { if (e.error !== 'aborted') bad = WHY[e.error] || 'Voice stopped working: ' + e.error; };
  r.onend = () => { on = null; duck(false); done(all.trim(), all.trim() ? '' : bad); }; try { r.start(); } catch { on = null; duck(false); done('', 'Voice couldn’t start.'); } return () => r.stop();
}
const FR = /\b(le|la|les|des|une|est|pour|dans|que|qui|avec|sur|pas|vous|je|et)\b/gi, EN = /\b(the|is|and|for|with|this|that|to|of|in|you|are)\b/gi;
export function say(s, then, { localOnly = false } = {}) {
  if (!canSpeak) return false; hush(); s = plain(s).slice(0, 4000); const l = (s.match(FR) || []).length > (s.match(EN) || []).length ? 'fr' : 'en', v = speechSynthesis.getVoices().filter(v => v.lang.startsWith(l) && (!localOnly || v.localService === true)), voice = v.find(v => /natural|google/i.test(v.name)) || v[0], parts = s.match(/[^.!?\n]+[.!?\n]*/g) || []; // short pieces: long ones get cut off in Chrome
  if (localOnly && !voice) return false;
  if (!parts.length) return then?.(); duck(true); parts.forEach((p, i) => { const u = new SpeechSynthesisUtterance(p.trim()); u.lang = voice?.lang || l; if (voice) u.voice = voice; u.rate = 1.05; if (i === parts.length - 1) u.onend = u.onerror = () => { duck(false); then?.(); }; speechSynthesis.speak(u); }); return true;
}
export const sayLocal = s => say(s, undefined, { localOnly: true });
export const speaking = () => canSpeak && speechSynthesis.speaking, hush = () => { if (speaking()) { speechSynthesis.cancel(); duck(false); } };
