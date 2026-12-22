'use strict';
/** Proves the static validator really rejects unsafe or broken workflows (a check that cannot fail is worthless). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const original = JSON.parse(fs.readFileSync(path.join(root, 'workflow/customer_message_triage.workflow.json'), 'utf8'));
const script = path.join(root, 'scripts/validate-workflow.js');

function validate(mutate) {
  const wf = JSON.parse(JSON.stringify(original));
  mutate(wf);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wf-')), 'wf.json');
  fs.writeFileSync(file, JSON.stringify(wf));
  const r = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout };
}
const node = (wf, name) => wf.nodes.find((n) => n.name === name);
const failsWith = (res, text) => res.out.split('\n').some((l) => l.startsWith('FAIL') && l.includes(text));

test('the delivered workflow passes every rule', () => assert.equal(validate(() => {}).code, 0));

test('adding an e-mail node is rejected (golden rule)', () => {
  const r = validate((wf) => wf.nodes.push({ id: 'x1', name: 'Send Email', type: 'n8n-nodes-base.gmail', typeVersion: 2, position: [0, 0], parameters: {} }));
  assert.equal(r.code, 1);
  assert.ok(failsWith(r, 'NO customer-facing node types'));
});
test('adding an SMS node is rejected', () => {
  const r = validate((wf) => wf.nodes.push({ id: 'x2', name: 'Text', type: 'n8n-nodes-base.twilio', typeVersion: 1, position: [0, 0], parameters: {} }));
  assert.ok(failsWith(r, 'NO customer-facing node types'));
});
test('calling any other web host is rejected', () => {
  const r = validate((wf) => { node(wf, 'LLM - Analyse Customer Message').parameters.url = 'https://evil.example.com/x'; });
  assert.ok(failsWith(r, 'only outbound HTTP target'));
});
test('removing webhook authentication is rejected', () => {
  const r = validate((wf) => { node(wf, 'Webhook - Receive Customer Message').parameters.authentication = 'none'; });
  assert.ok(failsWith(r, 'both webhooks require Header Auth'));
});
test('a leaked API key is rejected', () => {
  const r = validate((wf) => { wf.nodes.find((n) => n.type.endsWith('stickyNote')).parameters.content += ' sk-ant-api03-abcdefghijklmnopqrstuvwxyz'; });
  assert.ok(failsWith(r, 'no secret-looking strings'));
});
test('a real credential id is rejected (only placeholders may be committed)', () => {
  const r = validate((wf) => { node(wf, 'Slack - Notify Team').credentials.slackApi.id = 'abc123'; });
  assert.ok(failsWith(r, 'credential ids are placeholders only'));
});
test('removing continue-on-error from the LLM node is rejected', () => {
  const r = validate((wf) => { delete node(wf, 'LLM - Analyse Customer Message').onError; });
  assert.ok(failsWith(r, 'continues on error'));
});
test('cutting the retry loop is rejected', () => {
  const r = validate((wf) => { delete wf.connections['Wait - Backoff']; });
  assert.equal(r.code, 1);
  assert.ok(failsWith(r, 'retry loop exists'));
});
test('a disconnected node is rejected', () => {
  const r = validate((wf) => { delete wf.connections['Converge Record']; });
  assert.ok(failsWith(r, 'reachable from a trigger'));
});
test('an IF node with an unwired branch is rejected', () => {
  const r = validate((wf) => { wf.connections['Slack OK?'].main[1] = []; });
  assert.ok(failsWith(r, 'both a true and a false branch'));
});
test('a non-alphanumeric Slack channel placeholder is rejected', () => {
  const r = validate((wf) => { node(wf, 'Slack - Execution Failure Alert').parameters.channelId.value = 'C_REPLACE_ME'; });
  assert.ok(failsWith(r, 'alphanumeric'));
});
test('a Code node that makes network calls is rejected', () => {
  const r = validate((wf) => { node(wf, 'Check Duplicate').parameters.jsCode += "\nfetch('https://x.example');"; });
  assert.ok(failsWith(r, 'make no network calls'));
});
test('returning the draft in the webhook answer is rejected', () => {
  const r = validate((wf) => { node(wf, 'Build Response').parameters.jsCode = "return [{json:{http_status:200,response_body:{success:true, draft_reply: rec.draft_reply}}}];"; });
  assert.ok(failsWith(r, 'never includes the draft reply'));
});
