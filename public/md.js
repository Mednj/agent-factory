// Turns an agent's Markdown into readable text. It only ever builds elements from text, so an answer can't run code here.
const el = (t, c, ...k) => { const e = document.createElement(t); if (c) e.className = c; e.append(...k); return e; };
const INLINE = /(`+)([\s\S]+?)\1(?!`)|\*\*([^\n]+?)\*\*(?!\*)|__([^\n]+?)__|~~([^\n]+?)~~|\*([^\s*][^*\n]*?)\*|(?<![\w])_([^\s_][^_\n]*?)_(?![\w])|!?\[([^\]\n]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)|(https?:\/\/[^\s<>()\]]+[^\s<>()\].,;:!?'"])|\\([\\`*_{}[\]()#+.!|~>-])/g;
function inline(s, depth = 0) {
  const out = []; let at = 0; if (depth > 4) return [s];
  for (const m of s.matchAll(INLINE)) {
    if (m.index > at) out.push(s.slice(at, m.index)); at = m.index + m[0].length; const [, , code, b1, b2, del, i1, i2, label, url, bare, esc] = m;
    if (code != null) out.push(el('code', '', code.trim() || code)); else if (b1 ?? b2) out.push(el('strong', '', ...inline(b1 ?? b2, depth + 1))); else if (del) out.push(el('del', '', ...inline(del, depth + 1))); else if (i1 ?? i2) out.push(el('em', '', ...inline(i1 ?? i2, depth + 1)));
    else if (url != null) { if (/^https?:\/\//i.test(url)) out.push(link(url, inline(label || url, depth + 1))); else out.push(el('span', 'path', label || url), label && label !== url && !url.startsWith('#') ? ` (${url})` : ''); } else if (bare) out.push(link(bare, [bare])); else if (esc) out.push(esc);
  }
  if (at < s.length) out.push(s.slice(at)); return out;
}
function link(href, kids) { const a = el('a', '', ...kids); a.href = href; a.target = '_blank'; a.rel = 'noreferrer noopener'; a.title = href; return a; }
const lines_ = t => { const l = []; t.forEach((s, i) => { if (i) l.push(/( {2}|\\)$/.test(t[i - 1]) ? el('br') : '\n'); l.push(...inline(s.replace(/( {2,}|\\)$/, ''))); }); return l; };
const cells = l => { const out = []; let c = '', code = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (ch === '\\' && l[i + 1] === '|') { c += '|'; i++; } else if (ch === '`') { code = !code; c += ch; } else if (ch === '|' && !code) { out.push(c); c = ''; } else c += ch; } out.push(c); if (!out[0].trim()) out.shift(); if (out.length && !out.at(-1).trim()) out.pop(); return out.map(s => s.trim()); };
const ITEM = /^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/, FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/, HR = /^\s*([-*_])(\s*\1){2,}\s*$/, HEAD = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*$/, SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
export function copyButton(get) { const b = el('button', 'copy', 'Copy'); b.type = 'button'; b.onclick = async () => { try { await navigator.clipboard.writeText(get()); b.textContent = 'Copied'; } catch { b.textContent = 'Couldn’t copy'; } setTimeout(() => b.textContent = 'Copy', 1500); }; return b; }
function block(L, depth = 0) {
  const out = []; let i = 0, para = []; const flush = () => { if (para.length) out.push(el('p', '', ...lines_(para))); para = []; };
  while (i < L.length) {
    const l = L[i]; let m;
    if (!l.trim()) { flush(); i++; }
    else if ((m = FENCE.exec(l))) { flush(); const end = m[1], ind = /^\s*/.exec(l)[0].length, body = []; i++; while (i < L.length && !(L[i].trim().startsWith(end) && !L[i].trim().replaceAll(end[0], ''))) body.push(L[i++].replace(new RegExp(`^\\s{0,${ind}}`), '')); i++; const t = body.join('\n'), pre = el('pre', m[2] === 'diff' ? 'diff' : ''); if (m[2] === 'diff') body.forEach((x, n) => { if (n) pre.append('\n'); pre.append(el('span', x[0] === '+' ? 'a' : x[0] === '-' ? 'd' : '', x)); }); else pre.append(t); pre.tabIndex = 0; out.push(el('div', 'code', el('div', 'lang', m[2] || 'text', copyButton(() => t)), pre)); }
    else if ((m = HEAD.exec(l))) { flush(); out.push(el('h' + Math.min(6, m[1].length + 2), 'h' + m[1].length, ...inline(m[2]))); i++; }
    else if (HR.test(l)) { flush(); out.push(el('hr')); i++; }
    else if (l.includes('|') && i + 1 < L.length && SEP.test(L[i + 1]) && L[i + 1].includes('-')) {
      flush(); const head = cells(l), al = cells(L[i + 1]).map(c => /^:.*:$/.test(c) ? 'center' : /:$/.test(c) ? 'right' : ''), row = (c, t) => el('tr', '', ...head.map((_, n) => { const d = el(t, '', ...inline(c[n] || '')); if (al[n]) d.style.textAlign = al[n]; return d; })), body = []; i += 2; while (i < L.length && L[i].trim() && L[i].includes('|')) body.push(row(cells(L[i++]), 'td')); const box = el('div', 'table', el('table', '', el('thead', '', row(head, 'th')), el('tbody', '', ...body))); box.tabIndex = 0; out.push(box);
    }
    else if (/^\s*>/.test(l) && depth < 6) { flush(); const q = []; while (i < L.length && /^\s*>/.test(L[i])) q.push(L[i++].replace(/^\s*>\s?/, '')); out.push(el('blockquote', '', ...block(q, depth + 1))); }
    else if ((m = ITEM.exec(l)) && depth < 8) {
      flush(); const base = m[1].length, num = /\d/.test(m[2]), list = el(num ? 'ol' : 'ul'); if (num) list.start = parseInt(m[2]);
      while (i < L.length && (m = ITEM.exec(L[i])) && m[1].length >= base && m[1].length < base + 2 && /\d/.test(m[2]) === num) {
        const own = [m[3]], pad = m[1].length + 2; i++; while (i < L.length) { const n = ITEM.exec(L[i]); if (n && n[1].length < pad) break; if (!L[i].trim()) { const x = L[i + 1]; if (x == null || !x.trim() || !(/^\s*/.exec(x)[0].length >= pad)) break; } else if (!n && /^\s*/.exec(L[i])[0].length < pad && !own.at(-1).trim()) break; else if (!n && !/^\s/.test(L[i]) && (HEAD.test(L[i]) || FENCE.test(L[i]) || HR.test(L[i]) || /^>/.test(L[i]))) break; own.push(L[i].replace(new RegExp(`^\\s{0,${pad + (num ? 1 : 0)}}`), '')); i++; }
        const li = el('li'), t = /^\[([ xX])\]\s+(.*)$/.exec(own[0]); if (t) { li.className = 'check'; li.append(el('span', 'box', t[1] === ' ' ? '☐ ' : '☑ ')); own[0] = t[2]; } const kids = block(own, depth + 1); if (kids[0]?.tagName === 'P') { li.append(...kids.shift().childNodes); } li.append(...kids); list.append(li);
        if (i < L.length && !L[i].trim()) { const n = ITEM.exec(L[i + 1] || ''); if (n && n[1].length >= base && n[1].length < base + 2 && /\d/.test(n[2]) === num) i++; }
      } out.push(list);
    }
    else { para.push(l.replace(/^\s+/, '')); i++; }
  }
  flush(); return out;
}
export const markdown = s => { const d = el('div', 'md'); d.append(...block(String(s || '').replace(/\r/g, '').replace(/\t/g, '    ').split('\n'))); return d; };
export const plain = s => String(s || '').replace(/```[\s\S]*?(```|$)/g, ' (code) ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '').replace(/^\s*\|?[\s|:-]+\|?\s*$/gm, '').replace(/(\*\*|__|`|~~)/g, '').replace(/\|/g, ', ').replace(/https?:\/\/\S+/g, 'link').trim();
