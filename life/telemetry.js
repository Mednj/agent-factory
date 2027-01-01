// Only counters with known meanings. Written tokens are not total tokens, price, or evidence of waste.
'use strict';
const count = n => Number.isSafeInteger(n) && n > 0 ? Math.min(n, 1e9) : 0;
const family = name => /opus/i.test(name) ? 'Opus' : /sonnet/i.test(name) ? 'Sonnet' : /haiku/i.test(name) ? 'Haiku' : /qwen/i.test(name) ? 'Qwen' : 'Other/unknown';
function telemetry(projects) {
  const agents = projects.slice(0, 100).flatMap(p => (p.agents || []).slice(0, 100)).slice(0, 256), models = new Map();
  for (const a of agents) {
    const name = family(String(a.model || '')), m = models.get(name) || { family: name, sessions: 0, outputTokens: 0 };
    m.sessions++; m.outputTokens += count(a.tokens); models.set(name, m);
  }
  return { sessions: agents.length, outputTokens: agents.reduce((n, a) => n + count(a.tokens), 0), toolSteps: agents.reduce((n, a) => n + count(a.tools), 0), models: [...models.values()], scope: 'Cumulative counters for currently visible sessions only. Input/cache tokens, task complexity, billing and historical sessions are unavailable.' };
}
function auditEvidence(data) {
  const facts = [{ ref: 'T1', fact: `${data.sessions} visible sessions have recorded ${data.outputTokens} written output tokens and ${data.toolSteps} tool steps. ${data.scope}` }];
  const opus = data.models.find(m => m.family === 'Opus');
  if (opus) facts.push({ ref: 'T2', fact: `${opus.sessions} visible Opus-family sessions recorded ${opus.outputTokens} written tokens. Model suitability and unnecessary expense cannot be determined from these counters.` });
  return facts;
}
function validateAudit(report, facts) {
  const prose = [report.headline, ...report.paragraphs].join(' '), numbers = s => (s.match(/\d+(?:[,.]\d+)*/g) || []).map(n => n.replaceAll(',', ''));
  const allowed = new Set(facts.flatMap(f => numbers(f.fact)));
  const unknownRef = (prose.match(/\b[FT]\d+\b/g) || []).some(ref => !facts.some(f => f.ref === ref));
  const withoutRefs = prose.replace(/\b[FT]\d+\b/g, '');
  if (unknownRef || report.interview.length || /[%$€£]/.test(prose) || numbers(withoutRefs).some(n => !allowed.has(n))) throw new Error('Unverified numeric audit claims or interviews were skipped. Measured evidence is displayed separately.');
}
module.exports = { telemetry, auditEvidence, validateAudit };
