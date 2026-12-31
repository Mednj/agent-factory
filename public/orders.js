// Sends your clicks to the factory. Without the key from start, the window can only watch.
let key = null, armed = false; const listeners = [];
try { const q = new URLSearchParams(location.hash.slice(1)); if (q.get('key')) { localStorage.setItem('key', q.get('key')); q.delete('key'); history.replaceState(null, '', q.size ? '#' + q : location.pathname); } key = localStorage.getItem('key'); } catch { }
export const canOrder = () => armed;
export async function order(what, body = {}) {
  const r = await fetch('/act/' + what, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Factory-Key': key || '' }, body: JSON.stringify(body) }), d = await r.json();
  if (r.status === 403) { armed = false; listeners.forEach(f => f()); } if (!r.ok) throw new Error(d.error || 'That didn’t work.'); return d;
}
export async function upload(file, name) { // a file you attach, kept on this computer
  if (file.size > 50e6) throw new Error('over 50 MB'); const r = await fetch('/upload', { method: 'POST', headers: { 'X-Factory-Key': key || '', 'X-File-Name': encodeURIComponent(name || file.name) }, body: file }), d = await r.json(); if (!r.ok) throw new Error(d.error || 'not uploaded'); return d;
}
export const onArmed = f => listeners.push(f);
export async function hello() { try { await order('hello'); armed = true; } catch { armed = false; } listeners.forEach(f => f()); }
