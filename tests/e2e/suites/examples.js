'use strict';
/** Runs the shipped examples/send-samples.sh against the deployed workflow, so the examples are tested, not just written. */
const path = require('path');
const { spawn } = require('child_process');
const cfg = require('../lib/config');

/** Async on purpose: the simulated AI and Slack live in THIS process, so a blocking (synchronous) subprocess call would freeze them. */
function exec(args, env, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn('bash', args, { env });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
  });
}

module.exports = async function examples(ctx, t) {
  const { mock, api, tableId } = ctx;
  mock.reset();
  const script = path.resolve(__dirname, '../../../examples/send-samples.sh');
  const env = { ...process.env, N8N_BASE_URL: ctx.client.url.triage.replace('/webhook/customer-message-triage', ''), N8N_WEBHOOK_TOKEN: cfg.TOKEN };

  const r = await exec([script], env, 120000);
  t('examples/send-samples.sh exits successfully', r.status === 0, `${r.status} ${r.stderr}`);
  const blocks = (r.stdout || '').split('\n== ').map((b) => b.replace(/^== /, ''));
  const block = (name) => blocks.find((b) => b.startsWith(name)) || '';

  for (const f of ['01-delivery', '02-trial-or-return', '03-warranty', '04-product-question', '05-complaint', '06-spam']) {
    const b = block(`${f}.json`);
    t(`${f}.json -> HTTP 200 and awaiting_approval`, /HTTP 200/.test(b) && /"status":"awaiting_approval"/.test(b), b);
  }
  t('05-complaint.json is escalated', /"escalated":true/.test(block('05-complaint.json')));
  for (const f of ['invalid-missing-id', 'invalid-empty-message', 'invalid-wrong-types']) {
    const b = block(`${f}.json`);
    t(`${f}.json -> HTTP 400 and failed`, /HTTP 400/.test(b) && /"status":"failed"/.test(b), b);
  }

  // the review example works on a message that exists
  const rv = await exec([script, path.resolve(__dirname, '../../../examples/requests/review-approve.json')], env, 60000);
  t('review-approve.json -> HTTP 200 and approved', /HTTP 200/.test(rv.stdout) && /"status":"approved"/.test(rv.stdout), rv.stdout);

  // sending the same examples again is protected by duplicate detection
  const again = await exec([script, path.resolve(__dirname, '../../../examples/requests/01-delivery.json')], env, 60000);
  t('sending an example twice answers "duplicate"', /"status":"duplicate"/.test(again.stdout), again.stdout);

  const rows = await api.rows(tableId);
  t('the log holds 6 processed messages + 3 failed attempts', rows.filter((x) => x.status !== 'failed').length === 6 && rows.filter((x) => x.status === 'failed').length === 3, `rows=${rows.length}`);
  const missing = await exec([script], { PATH: process.env.PATH }, 20000);
  t('the script explains what is missing when the environment is not set', missing.status !== 0 && /N8N_BASE_URL/.test(missing.stderr), missing.stderr);
};
