'use strict';
/**
 * Runs with the REAL Slack nodes (fake token). In a sandbox without internet, or with a fake token, the post fails; what is
 * proven is that n8n accepts and publishes the nodes' settings, builds the call, and that the failure path behaves correctly.
 */
module.exports = async function slackReal(ctx, t) {
  const { client, mock, api, tableId } = ctx;
  mock.reset();
  const r = await client.triage({ message_id: 'SLK-1', message: 'Where is my mattress?' });
  t('real Slack node: the workflow published and processed the message (AI called once)', mock.state.llmRequests.length === 1 && r.http === 202, JSON.stringify(r));
  t('real Slack node: a failed post is reported (status needs_human, notification "failed")', r.body.status === 'needs_human' && r.body.notification === 'failed' && r.body.logged === true, JSON.stringify(r));
  const row = (await api.rows(tableId)).find((x) => x.message_id === 'SLK-1') || {};
  t('real Slack node: the row is needs_human, keeps its draft, and records the Slack error', row.status === 'needs_human' && !!row.draft_reply && /Slack notification failed/.test(row.error_details || ''), JSON.stringify(row).slice(0, 300));
  t('real Slack node: the simulated Slack saw nothing (the real node was used)', mock.state.slackPosts.length === 0);
};
