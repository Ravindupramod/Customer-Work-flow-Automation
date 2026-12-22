#!/usr/bin/env node
'use strict';
/**
 * Static checks on workflow/customer_message_triage.workflow.json.
 * These encode the project's safety rules so that a careless edit cannot silently break them.
 * Exit code 1 if any rule fails.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const wfPath = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'workflow/customer_message_triage.workflow.json');
const wf = JSON.parse(fs.readFileSync(wfPath, 'utf8'));
const raw = fs.readFileSync(wfPath, 'utf8');
const nodes = wf.nodes;
const byName = new Map(nodes.map((n) => [n.name, n]));
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

// ---- structure -------------------------------------------------------------------------------
check('workflow has a name and nodes', wf.name && Array.isArray(nodes) && nodes.length > 0);
check('node ids are unique', new Set(nodes.map((n) => n.id)).size === nodes.length);
check('node names are unique', byName.size === nodes.length);

const edges = [];
for (const [from, outs] of Object.entries(wf.connections || {})) {
  (outs.main || []).forEach((targets, outIndex) => (targets || []).forEach((t) => edges.push({ from, outIndex, to: t.node })));
}
const dangling = edges.filter((e) => !byName.has(e.from) || !byName.has(e.to));
check('every connection points at an existing node', dangling.length === 0, dangling.map((e) => `${e.from}->${e.to}`).join(', '));

const functional = nodes.filter((n) => n.type !== 'n8n-nodes-base.stickyNote');
const triggers = functional.filter((n) => /webhook$|errorTrigger$/.test(n.type) && !/respond/i.test(n.type));
const reach = new Set(triggers.map((n) => n.name));
let grew = true;
while (grew) {
  grew = false;
  for (const e of edges) if (reach.has(e.from) && !reach.has(e.to)) { reach.add(e.to); grew = true; }
}
const orphans = functional.filter((n) => !reach.has(n.name)).map((n) => n.name);
check('every functional node is reachable from a trigger', orphans.length === 0, orphans.join(', '));

const ifNodes = functional.filter((n) => n.type === 'n8n-nodes-base.if');
const badIf = ifNodes.filter((n) => {
  const outs = (wf.connections[n.name] || {}).main || [];
  return !(outs[0] && outs[0].length && outs[1] && outs[1].length);
}).map((n) => n.name);
check('every IF node has both a true and a false branch wired', badIf.length === 0, badIf.join(', '));

// ---- the golden rule: nothing can contact a customer ------------------------------------------
const FORBIDDEN = /(gmail|emailsend|sendgrid|mailgun|mailchimp|smtp|twilio|vonage|whatsapp|telegram|facebook|instagram|twitter|linkedin|discord|msteams|intercom|zendesk|freshdesk|helpscout|sms|messagebird)/i;
const customerFacing = functional.filter((n) => FORBIDDEN.test(n.type));
check('NO customer-facing node types (e-mail, SMS, social, helpdesk)', customerFacing.length === 0, customerFacing.map((n) => n.type).join(', '));

const httpNodes = functional.filter((n) => n.type === 'n8n-nodes-base.httpRequest');
const hosts = httpNodes.map((n) => { try { return new URL(n.parameters.url).host; } catch { return `(expression) ${n.parameters.url}`; } });
check('only outbound HTTP target is the LLM API (api.anthropic.com)', hosts.length > 0 && hosts.every((h) => h === 'api.anthropic.com'), hosts.join(', '));
const slackNodes = functional.filter((n) => n.type === 'n8n-nodes-base.slack');
check('Slack nodes only post channel messages (internal notification)', slackNodes.length > 0 &&
  slackNodes.every((n) => (n.parameters.select || 'channel') === 'channel'), '');
check('no Slack node can message a user directly', slackNodes.every((n) => n.parameters.select !== 'user'));
const codeBlob = functional.filter((n) => n.type === 'n8n-nodes-base.code').map((n) => n.parameters.jsCode).join('\n');
check('Code nodes make no network calls', !/\b(fetch|XMLHttpRequest|require\(|import\()/.test(codeBlob));
check('webhook response never includes the draft reply',
  !/response_body:\s*\{[^}]*draft_reply/s.test(wf.nodes.find((n) => n.name === 'Build Response').parameters.jsCode));

// ---- access control ---------------------------------------------------------------------------
const webhooks = functional.filter((n) => n.type === 'n8n-nodes-base.webhook');
check('exactly two webhooks (triage + review)', webhooks.length === 2);
check('both webhooks require Header Auth', webhooks.every((n) => n.parameters.authentication === 'headerAuth'));
check('both webhooks answer through a Respond node', webhooks.every((n) => n.parameters.responseMode === 'responseNode'));
check('webhook paths are the documented ones',
  webhooks.map((n) => n.parameters.path).sort().join() === 'customer-message-review,customer-message-triage');
check('triage webhook is POST', webhooks.every((n) => n.parameters.httpMethod === 'POST'));

// ---- resilience policy ------------------------------------------------------------------------
const external = functional.filter((n) => /dataTable$|httpRequest$|slack$/.test(n.type));
const noContinue = external.filter((n) => n.onError !== 'continueRegularOutput').map((n) => n.name);
check('every Data Table / HTTP / Slack node continues on error (failures are handled explicitly)', noContinue.length === 0, noContinue.join(', '));
const gets = functional.filter((n) => n.type.endsWith('dataTable') && n.parameters.operation === 'get');
check('lookup nodes always output data (so "no row found" still flows)', gets.every((n) => n.alwaysOutputData === true));
const dts = functional.filter((n) => n.type.endsWith('dataTable'));
check('all Data Table nodes point at the same table placeholder',
  new Set(dts.map((n) => JSON.stringify(n.parameters.dataTableId))).size === 1);
check('retry loop exists (Wait node feeds the LLM node)',
  edges.some((e) => e.from === 'Wait - Backoff' && e.to === 'LLM - Analyse Customer Message'));
check('retry delay doubles (5 * 2^n seconds)', /5\s*\*\s*Math\.pow\(2,\s*\$runIndex\)/.test(byName.get('Wait - Backoff').parameters.amount));
check('LLM call has a 30 s timeout', byName.get('LLM - Analyse Customer Message').parameters.options.timeout === 30000);
check('error workflow lane exists (Error Trigger -> Slack alert)',
  edges.some((e) => e.from === 'Error Trigger' && e.to === 'Slack - Execution Failure Alert'));

// ---- secrets & placeholders --------------------------------------------------------------------
check('no secret-looking strings (API keys / Slack tokens)', !/(sk-ant-|sk-[A-Za-z0-9]{20,}|xox[abprs]-|AKIA[0-9A-Z]{12,}|Bearer\s+[A-Za-z0-9._-]{20,})/.test(raw));
const credIds = functional.flatMap((n) => Object.values(n.credentials || {}).map((c) => c.id));
check('credential ids are placeholders only', credIds.length > 0 && credIds.every((id) => id === 'REPLACE'), [...new Set(credIds)].join(', '));
check('Data Table id is a placeholder', dts.every((n) => n.parameters.dataTableId.value === 'REPLACE_WITH_TABLE_ID'));
const cfg = byName.get('Config - Edit Me');
const cfgVals = Object.fromEntries(cfg.parameters.assignments.assignments.map((a) => [a.name, a.value]));
check('Config node holds supportChannelId, escalationChannelId, llmModel',
  ['supportChannelId', 'escalationChannelId', 'llmModel'].every((k) => k in cfgVals));
check('escalation channel defaults to empty', cfgVals.escalationChannelId === '');
const alert = byName.get('Slack - Execution Failure Alert');
check('crash-alert channel placeholder is alphanumeric (n8n refuses to publish otherwise)',
  /^[A-Za-z0-9]{2,}$/.test(alert.parameters.channelId.value), alert.parameters.channelId.value);

// ---- documentation notes ----------------------------------------------------------------------
const notes = nodes.filter((n) => n.type === 'n8n-nodes-base.stickyNote').length;
check('workflow has 7 explanatory sticky notes (start + six lanes)', notes === 7, `found ${notes}`);
check('34 functional nodes', functional.length === 34, `found ${functional.length}`);

// ---- report -----------------------------------------------------------------------------------
let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : `  [${r.detail}]`}`);
}
console.log(`\n${results.length - failed} passed, ${failed} failed  (${path.relative(root, wfPath)})`);
process.exit(failed ? 1 : 0);
