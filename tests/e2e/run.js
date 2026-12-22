#!/usr/bin/env node
'use strict';
/**
 * End-to-end tests: the delivered workflow is imported into a REAL n8n instance and driven through its real web addresses
 * with a real Data Table. Only the two internet services (AI provider, Slack) are simulated.
 *
 *   npm run test:e2e                    install n8n if needed (first run only), run everything
 *   npm run test:e2e -- --skip-install  assume n8n is already installed (E2E_DIR)
 *   npm run test:e2e -- --only=samples  run selected suites: samples, matrix, special, slack-real, examples
 */
const fs = require('fs');
const path = require('path');
const cfg = require('./lib/config');
const n8n = require('./lib/n8n');
const mockServer = require('./lib/mock-server');
const { buildTestWorkflow } = require('./lib/workflow-variants');
const { recorder, client } = require('./lib/harness');

const SUITES = {
  samples: require('./suites/samples'),
  matrix: require('./suites/matrix'),
  special: require('./suites/special'),
  'slack-real': require('./suites/slack-real'),
  examples: require('./suites/examples'),
};
const PHASES = [
  { title: 'Phase 1 - delivered workflow, simulated AI and Slack', mode: 'mock', suites: ['samples', 'matrix', 'special'] },
  { title: 'Phase 2 - the REAL Slack nodes (fake token)', mode: 'slackreal', suites: ['slack-real'] },
  { title: 'Phase 3 - the shipped example requests', mode: 'mock', suites: ['examples'] },
];

async function main() {
  const args = process.argv.slice(2);
  const onlyArg = args.find((a) => a.startsWith('--only='));
  const only = onlyArg ? onlyArg.slice(7).split(',') : null;
  const original = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../workflow/customer_message_triage.workflow.json'), 'utf8'));

  if (!args.includes('--skip-install')) n8n.ensureInstalled();
  fs.mkdirSync(cfg.DIR, { recursive: true });
  const mock = await mockServer.start(cfg.MOCK_PORT);
  const instance = await n8n.start();
  const checks = [];
  const started = Date.now();

  try {
    const api = new n8n.Api(instance.base);
    await api.signIn();
    const credentials = {
      webhook: (await api.createHeaderAuth('E2E webhook token', 'X-Webhook-Token', cfg.TOKEN)).id,
      llm: (await api.createHeaderAuth('E2E LLM key', 'x-api-key', cfg.LLM_KEY)).id,
      slack: (await api.createSlackCredential('E2E fake Slack')).id,
    };
    let current = null;

    async function deploy(mode) {
      if (current) { await api.removeWorkflow(current.mainId); await api.deleteTable(current.tableId).catch(() => {}); }
      const table = await api.createTable(cfg.TABLE_NAME, cfg.TABLE_COLUMNS);
      const wf = buildTestWorkflow(original, { tableId: table.id, credentials, mode, mockUrl: mock.url });
      const created = await api.importWorkflow(wf);
      // the workflow is its own error workflow (set-up step 8 in the docs)
      const patched = await api.patchWorkflow(created.id, { settings: { ...(created.settings || wf.settings), errorWorkflow: created.id }, versionId: created.versionId });
      await api.activate(created.id, patched.versionId || created.versionId);
      const c = client(instance.base, mock);
      for (let i = 0; i < 40; i++) {            // wait until the production webhook is registered
        const r = await fetch(c.url.triage, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        if (r.status !== 404) break;
        await new Promise((res) => setTimeout(res, 500));
      }
      current = { mainId: created.id, tableId: table.id };
      return { client: c, mock, api, tableId: table.id, mainId: created.id };
    }

    for (const phase of PHASES) {
      const names = phase.suites.filter((s) => !only || only.includes(s));
      if (!names.length) continue;
      console.log(`\n=== ${phase.title} ===`);
      const ctx = await deploy(phase.mode);
      for (const name of names) {
        console.log(`\n--- suite: ${name} ---`);
        const rec = recorder(name);
        try { await SUITES[name](ctx, rec.t); } catch (e) { rec.t(`suite "${name}" ran to completion`, false, e.stack || e); }
        checks.push(...rec.checks);
      }
    }
  } finally {
    await n8n.stop(instance);
    await mock.close();
  }

  const failed = checks.filter((c) => !c.pass);
  const bySuite = {};
  for (const c of checks) { bySuite[c.suite] ??= { pass: 0, fail: 0 }; bySuite[c.suite][c.pass ? 'pass' : 'fail']++; }
  console.log('\n================ SUMMARY ================');
  for (const [s, v] of Object.entries(bySuite)) console.log(`${v.fail ? 'FAIL' : 'PASS'}  ${s.padEnd(12)} ${v.pass} passed, ${v.fail} failed`);
  console.log(`\n${checks.length - failed.length} of ${checks.length} end-to-end checks passed in ${((Date.now() - started) / 1000).toFixed(0)} s  (n8n ${cfg.N8N_VERSION})`);
  fs.writeFileSync(path.join(cfg.DIR, 'last-results.json'), JSON.stringify({ n8n: cfg.N8N_VERSION, at: new Date().toISOString(), bySuite, failed }, null, 2));
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
