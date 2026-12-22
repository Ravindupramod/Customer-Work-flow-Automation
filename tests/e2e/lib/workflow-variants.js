'use strict';
/**
 * Builds the test copy of the delivered workflow. Only environment-specific values change:
 *   - Data Table placeholder -> the real table created for the run
 *   - credential placeholders -> real credentials created for the run
 *   - Config node -> test channel ids (support + escalation)
 *   - LLM node -> points at the local simulated AI, shorter time-out
 *   - mode "mock":      Slack nodes -> HTTP calls to the simulated Slack (identical error handling)
 *   - mode "slackreal": the REAL Slack nodes are kept (with a fake token), to prove they accept their settings
 */
const cfg = require('./config');

const asExpr = (v) => (typeof v === 'string' && v.startsWith('=') ? v.replace(/^=\{\{\s*|\s*\}\}$/g, '') : JSON.stringify(v));

function buildTestWorkflow(original, { tableId, credentials, mode, mockUrl }) {
  const wf = JSON.parse(JSON.stringify(original));
  wf.name = `Customer Message Triage (e2e ${mode})`;
  delete wf.active;
  for (const n of wf.nodes) {
    if (n.parameters && n.parameters.dataTableId) n.parameters.dataTableId = { __rl: true, mode: 'id', value: tableId };
    if (n.credentials && n.credentials.httpHeaderAuth) {
      const isLlm = n.name.startsWith('LLM');
      n.credentials.httpHeaderAuth = { id: isLlm ? credentials.llm : credentials.webhook, name: isLlm ? 'E2E LLM key' : 'E2E webhook token' };
    }
    if (n.name === 'Config - Edit Me') {
      for (const a of n.parameters.assignments.assignments) {
        if (a.name === 'supportChannelId') a.value = cfg.CHANNELS.support;
        if (a.name === 'escalationChannelId') a.value = cfg.CHANNELS.escalation;
      }
    }
    if (n.name.startsWith('LLM')) {
      n.parameters.url = `${mockUrl}/llm`;
      n.parameters.options.timeout = cfg.TEST_LLM_TIMEOUT_MS;
    }
    if (n.type === 'n8n-nodes-base.slack') {
      if (mode === 'slackreal') {
        n.credentials = { slackApi: { id: credentials.slack, name: 'E2E fake Slack' } };
      } else {
        const channel = asExpr(n.parameters.channelId.value);
        const text = asExpr(n.parameters.text);
        n.type = 'n8n-nodes-base.httpRequest';
        n.typeVersion = 4.2;
        delete n.credentials;
        n.parameters = {
          method: 'POST', url: `${mockUrl}/slack`, sendBody: true, specifyBody: 'json',
          jsonBody: `={{ JSON.stringify({ channel: ${channel}, text: ${text} }) }}`, options: {},
        };
      }
    }
  }
  return wf;
}

/** A throw-away workflow that crashes on purpose, used to prove the crash-alert lane works. */
function buildCrashWorkflow(mainWorkflowId) {
  return {
    name: 'e2e crash test',
    nodes: [
      { parameters: { httpMethod: 'POST', path: 'crash-test', responseMode: 'lastNode', options: {} }, id: 'c1', name: 'Webhook', type: 'n8n-nodes-base.webhook', typeVersion: 2, position: [0, 0], webhookId: '11111111-1111-4111-8111-111111111111' },
      { parameters: { jsCode: "throw new Error('deliberate crash for the alert test <b>&</b>');" }, id: 'c2', name: 'Boom', type: 'n8n-nodes-base.code', typeVersion: 2, position: [240, 0] },
    ],
    connections: { Webhook: { main: [[{ node: 'Boom', type: 'main', index: 0 }]] } },
    settings: { executionOrder: 'v1', errorWorkflow: mainWorkflowId },
  };
}

module.exports = { buildTestWorkflow, buildCrashWorkflow };
