'use strict';
/** The six sample messages from the brief, duplicate detection and the approval endpoint, with log / Slack / AI-request assertions. */
const cfg = require('../lib/config');

const SAMPLES = [
  { id: 'MSG-1001', body: { channel: 'email', customer_name: 'Sarah', customer_email: 'sarah@example.com', order_number: 'PL-48213', message: "Hi, my mattress was meant to arrive on Monday and it's now Thursday. No one has called me. Where is it?" }, category: 'delivery', urgency: 'high', sentiment: 'negative' },
  { id: 'MSG-1002', body: { channel: 'email', customer_name: 'Tom', message: "We've had the mattress for three weeks and it's just too firm for my back. Can I return it?" }, category: 'trial_or_return', urgency: 'medium', sentiment: 'neutral' },
  { id: 'MSG-1003', body: { message: "There's a dip forming on one side after 14 months. Is that covered by the warranty?" }, category: 'warranty', urgency: 'medium', sentiment: 'neutral' },
  { id: 'MSG-1004', body: { message: "What's the difference between your medium and firm latex mattress? I'm a side sleeper." }, category: 'product_question', urgency: 'low', sentiment: 'neutral' },
  { id: 'MSG-1005', body: { customer_name: 'Ana', message: "This is the worst service I've ever had. Third email and still no refund. I'm going to leave a review everywhere." }, category: 'complaint', urgency: 'high', sentiment: 'negative', escalated: true },
  { id: 'MSG-1006', body: { message: "Congratulations! You've been selected for a free SEO audit, reply now." }, category: 'other', urgency: 'low', sentiment: 'neutral' },
];

module.exports = async function samples(ctx, t) {
  const { client, mock, api, tableId } = ctx;
  mock.reset();

  const results = await Promise.all(SAMPLES.map((s) => client.triage({ message_id: s.id, ...s.body })));
  SAMPLES.forEach((s, i) => {
    const r = results[i];
    t(`${s.id}: answer 200, awaiting_approval, ${s.category}/${s.urgency}${s.escalated ? ', escalated' : ''}`,
      r.http === 200 && r.body.success === true && r.body.status === 'awaiting_approval' && r.body.category === s.category &&
      r.body.urgency === s.urgency && r.body.escalated === !!s.escalated && r.body.logged === true && r.body.notification === 'sent', JSON.stringify(r));
    t(`${s.id}: the answer does not contain the draft reply`, !JSON.stringify(r.body).includes('draft'));
  });

  const rows = await api.rows(tableId);
  t('exactly six rows in the log (the "received" row is updated, not duplicated)', rows.length === 6, `rows=${rows.length}`);
  const row = (id) => rows.find((r) => r.message_id === id) || {};
  SAMPLES.forEach((s) => {
    const r = row(s.id);
    t(`${s.id}: log row has status, category, urgency, sentiment, summary and draft`,
      r.status === 'awaiting_approval' && r.category === s.category && r.urgency === s.urgency && r.sentiment === s.sentiment && r.summary && r.draft_reply && r.original_message === s.body.message,
      JSON.stringify(r));
  });
  const r1 = row('MSG-1001');
  t('MSG-1001: optional fields stored (channel, name, e-mail, order number)',
    r1.channel === 'email' && r1.customer_name === 'Sarah' && r1.customer_email === 'sarah@example.com' && r1.order_number === 'PL-48213', JSON.stringify(r1));
  t('log timestamps are valid ISO dates', rows.every((r) => !Number.isNaN(Date.parse(r.timestamp))));

  const posts = mock.state.slackPosts;
  t('six Slack posts were made', posts.length === 6, `posts=${posts.length}`);
  const post = (id) => posts.find((p) => p.text.includes(`Message ID: ${id}`)) || { text: '', channel: '' };
  t('MSG-1005 (complaint + high) goes to the ESCALATION channel with the banner',
    post('MSG-1005').channel === cfg.CHANNELS.escalation && /ESCALATION - HIGH-PRIORITY COMPLAINT/.test(post('MSG-1005').text), JSON.stringify(post('MSG-1005')).slice(0, 200));
  t('the other five go to the SUPPORT channel without a banner',
    SAMPLES.filter((s) => !s.escalated).every((s) => post(s.id).channel === cfg.CHANNELS.support && !/ESCALATION/.test(post(s.id).text)));
  t('every Slack post carries the approval status and the no-auto-reply sentence',
    posts.every((p) => /AWAITING HUMAN APPROVAL/.test(p.text) && /does not send customer replies automatically/.test(p.text)));
  t('Slack post for MSG-1001 shows customer, e-mail, channel, order number, category, summary, draft and original message',
    ['Customer: Sarah', 'Customer Email: sarah@example.com', 'Channel: email', 'Order Number: PL-48213', 'Category: delivery', 'Summary:', 'AI Draft Reply:', 'Original Customer Message:'].every((s) => post('MSG-1001').text.includes(s)));

  const reqs = mock.state.llmRequests;
  t('the AI received six requests', reqs.length === 6, `requests=${reqs.length}`);
  t('AI requests carry the API key, API version header, default model and forced tool',
    reqs.every((q) => q.apiKey === cfg.LLM_KEY && q.version === '2023-06-01' && q.model === 'claude-sonnet-5-5' && q.toolChoice && q.toolChoice.name === 'record_triage' && q.maxTokens === 1024));
  t('customer text is wrapped in data markers', reqs.every((q) => q.text.includes('<customer_message>') && q.text.includes('</customer_message>')));

  // ---- duplicate detection
  const dup = await client.triage({ message_id: 'MSG-1001', message: 'sent again' });
  t('duplicate MSG-1001 is detected (answer 200, status "duplicate", existing status reported)',
    dup.http === 200 && dup.body.status === 'duplicate' && dup.body.existing_status === 'awaiting_approval', JSON.stringify(dup));
  t('a duplicate triggers no new AI call and no new Slack post', mock.state.llmRequests.length === 6 && mock.state.slackPosts.length === 6);

  // ---- review endpoint
  const rv = (decision, id = 'MSG-1001', reviewer = 'Priya') => client.review({ message_id: id, decision, reviewer });
  let r = await rv('approved');
  t('review: approve MSG-1001 -> 200 with reviewer, time and the "nothing was sent" note',
    r.http === 200 && r.body.status === 'approved' && r.body.reviewed_by === 'Priya' && !!r.body.reviewed_at && /No reply has been sent/.test(r.body.note), JSON.stringify(r));
  r = await rv('rejected', 'MSG-1001', 'Sam');
  t('review: changing a decision after approval is refused (409, current status reported)', r.http === 409 && r.body.current_status === 'approved', JSON.stringify(r));
  r = await rv('needs_revision', 'MSG-1002');
  t('review: needs_revision accepted', r.http === 200 && r.body.status === 'needs_revision', JSON.stringify(r));
  r = await rv('rejected', 'MSG-1002');
  t('review: needs_revision -> rejected accepted', r.http === 200 && r.body.status === 'rejected', JSON.stringify(r));
  r = await rv('approved', 'NO-SUCH-ID');
  t('review: unknown message id -> 404', r.http === 404, JSON.stringify(r));
  r = await rv('send_now', 'MSG-1003');
  t('review: unknown decision -> 400', r.http === 400, JSON.stringify(r));
  r = await client.review({ message_id: 'MSG-1003', decision: 'approved' });
  t('review: missing reviewer -> 400', r.http === 400, JSON.stringify(r));
  r = await client.review({ message_id: 'MSG-1003', decision: 'approved', reviewer: 'x' }, { headers: { 'Content-Type': 'application/json' } });
  t('review: missing token -> 403', r.http === 403, JSON.stringify(r));

  const after = await api.rows(tableId);
  const a1 = after.find((x) => x.message_id === 'MSG-1001') || {};
  const a2 = after.find((x) => x.message_id === 'MSG-1002') || {};
  const a3 = after.find((x) => x.message_id === 'MSG-1003') || {};
  t('log: MSG-1001 is approved, with reviewer name and time', a1.status === 'approved' && a1.reviewed_by === 'Priya' && !Number.isNaN(Date.parse(a1.reviewed_at)), JSON.stringify(a1));
  t('log: MSG-1002 is rejected; its AI fields are intact', a2.status === 'rejected' && a2.reviewed_by === 'Priya' && a2.category === 'trial_or_return' && !!a2.draft_reply, JSON.stringify(a2));
  t('log: MSG-1003 was not changed by the refused requests', a3.status === 'awaiting_approval' && !a3.reviewed_by, JSON.stringify(a3));
  t('review requests send nothing to Slack or the AI', mock.state.slackPosts.length === 6 && mock.state.llmRequests.length === 6);
};
