// "Last active 2 days ago": when someone last worked on a floor, in words. No page code here, so the tests can load it.
const MIN = 6e4, H = 60 * MIN, D = 24 * H;
const n = (x, one) => `${x} ${one}${x === 1 ? '' : 's'} ago`;
export function lastActive(...times) { // the newest of the given times (ms); the last argument may be { now }
  const o = typeof times.at(-1) === 'object' && times.at(-1) ? times.pop() : {}, now = o.now ?? Date.now();
  const t = Math.max(0, ...times.filter(x => Number.isFinite(x) && x > 0)); if (!t) return '';
  const q = Math.max(0, now - t);
  const when = q < MIN ? 'just now' : q < H ? n(Math.floor(q / MIN), 'minute') : q < D ? n(Math.floor(q / H), 'hour') : q < 2 * D ? 'yesterday'
    : q < 14 * D ? n(Math.floor(q / D), 'day') : q < 60 * D ? n(Math.floor(q / (7 * D)), 'week') : q < 365 * D ? n(Math.floor(q / (30 * D)), 'month') : n(Math.floor(q / (365 * D)), 'year');
  return 'Last active ' + when;
}
