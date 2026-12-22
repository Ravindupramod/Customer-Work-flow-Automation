/**
 * Build a log record and internal Slack notification for input that failed
 * validation. The LLM is never called on this path.
 */
const n = $json;
const r = n.record;
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const log_id = 'INVALID-' + n.execution_id;     // unique, so bad input never collides with a real message_id
const notify = !!(r.message_id || r.message || (n.raw_excerpt && n.raw_excerpt !== '{}'));
const details = `Validation failed: ${n.errors.join('; ')} | supplied message_id: ${r.message_id || '(none)'} | payload: ${n.raw_excerpt}`;
const slack_text = [
  ':x: *CUSTOMER MESSAGE – INVALID INPUT (NOT PROCESSED)*', '',
  `Log reference: ${log_id}`, `Supplied message_id: ${esc(r.message_id) || '-'}`, `Channel: ${esc(r.channel) || '-'}`, '',
  'Validation errors:', esc(n.errors.join('; ')), '',
  'Received payload (truncated):', esc(n.raw_excerpt), '',
  'Status: FAILED - no AI analysis was run and no reply was sent. Please check the sending system.',
].join('\n');
return [{ json: {
  timestamp: n.received_at, message_id: log_id, supplied_message_id: r.message_id, channel: r.channel,
  customer_name: r.customer_name, customer_email: r.customer_email, order_number: r.order_number,
  category: '', urgency: '', sentiment: '', summary: '', draft_reply: '',
  original_message: r.message, status: 'failed', error_details: details,
  escalate: false, notify, errors: n.errors, slack_text,
}}];
