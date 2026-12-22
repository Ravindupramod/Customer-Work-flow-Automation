'use strict';
/** Crash alert: a deliberately failing workflow must produce a Slack alert through the triage workflow's error lane. */
const { buildCrashWorkflow } = require('../lib/workflow-variants');
const { waitFor } = require('../lib/harness');

module.exports = async function special(ctx, t) {
  const { client, mock, api, mainId } = ctx;
  mock.reset();
  const crash = await api.importWorkflow(buildCrashWorkflow(mainId));
  await api.activate(crash.id, crash.versionId);
  await waitFor(async () => (await fetch(client.url.crash, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status !== 404, { timeoutMs: 15000 });
  mock.reset();
  await fetch(client.url.crash, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const alert = await waitFor(async () => mock.state.slackPosts.find((p) => /execution failed/i.test(p.text)), { timeoutMs: 25000 });
  t('a crashing workflow produces a Slack crash alert', !!alert, JSON.stringify(mock.state.slackPosts).slice(0, 300));
  if (alert) {
    t('the alert names the failed node, the workflow and links to the execution', /Failed node: Boom/.test(alert.text) && /Workflow: e2e crash test/.test(alert.text) && /Execution: http/.test(alert.text), alert.text);
    t('the alert escapes the error text (no raw <b> or bare &)', alert.text.includes('&lt;b&gt;&amp;&lt;/b&gt;') && !alert.text.includes('<b>'), alert.text);
    t('the alert reminds the team that the message may not have been triaged', /may not have been triaged/.test(alert.text));
  }
  await api.removeWorkflow(crash.id);
};
