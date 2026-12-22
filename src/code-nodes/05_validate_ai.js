/**
 * Parse and validate the LLM output, then build the audit log record and
 * HTML-escaped Slack notification text.
 */
const c = $json;
const n = $('Normalize & Validate Input').first().json;
const r = n.record;
const CATEGORIES = ['delivery', 'trial_or_return', 'warranty', 'product_question', 'complaint', 'other'];
const URGENCIES = ['low', 'medium', 'high'];
const SENTIMENTS = ['positive', 'neutral', 'negative'];
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const dash = s => (s && String(s).trim()) ? esc(s) : '-';

const errors = [];
let ai = null;
let rawExcerpt = '';

if (c.llm_state !== 'ok') {
  errors.push('LLM call failed: ' + c.llm_reason);
} else {
  const content = Array.isArray(c.llm_body && c.llm_body.content) ? c.llm_body.content : [];
  try { rawExcerpt = JSON.stringify(content).slice(0, 400); } catch (e) {}
  let parsed;
  try {
    const tool = content.find(b => b && b.type === 'tool_use' && b.name === 'record_triage');
    if (tool) parsed = tool.input;
    else {
      const t = content.find(b => b && b.type === 'text' && typeof b.text === 'string');
      if (!t) throw new Error('no structured output in response');
      parsed = JSON.parse(t.text);
    }
    if (!isObj(parsed)) throw new Error('output is not a JSON object');
  } catch (e) { errors.push('Malformed LLM output: ' + e.message); }

  if (c.llm_body && c.llm_body.stop_reason === 'max_tokens') errors.push('LLM output was truncated (max_tokens)');
  if (isObj(parsed)) {
    for (const f of ['category', 'urgency', 'sentiment', 'summary', 'draft_reply']) if (!(f in parsed)) errors.push(`missing field: ${f}`);
    if ('category' in parsed && !CATEGORIES.includes(parsed.category)) errors.push(`invalid category: ${JSON.stringify(parsed.category)}`);
    if ('urgency' in parsed && !URGENCIES.includes(parsed.urgency)) errors.push(`invalid urgency: ${JSON.stringify(parsed.urgency)}`);
    if ('sentiment' in parsed && !SENTIMENTS.includes(parsed.sentiment)) errors.push(`invalid sentiment: ${JSON.stringify(parsed.sentiment)}`);
    for (const f of ['summary', 'draft_reply']) {
      if (f in parsed && (typeof parsed[f] !== 'string' || !parsed[f].trim())) errors.push(`${f} must be a non-empty string`);
    }
    if (!errors.length) ai = { category: parsed.category, urgency: parsed.urgency, sentiment: parsed.sentiment, summary: parsed.summary.trim(), draft_reply: parsed.draft_reply.trim() };
  }
}

const ok = !!ai;
const escalate = ok && ai.category === 'complaint' && ai.urgency === 'high';
const error_details = ok ? '' : errors.join('; ') + (rawExcerpt ? ` | raw: ${rawExcerpt}` : '') + ` | llm_attempts: ${c.attempts ?? '?'}`;

const head = [
  `Message ID: ${dash(r.message_id)}`, `Customer: ${dash(r.customer_name)}`, `Customer Email: ${dash(r.customer_email)}`,
  `Channel: ${dash(r.channel)}`, `Order Number: ${dash(r.order_number)}`,
];
let slack_text;
if (ok) {
  slack_text = [
    ...(escalate ? [':rotating_light: *ESCALATION - HIGH-PRIORITY COMPLAINT* :rotating_light:', ''] : []),
    '*CUSTOMER MESSAGE – AI TRIAGE*', '', ...head, '',
    `Category: ${ai.category}`, `Urgency: ${ai.urgency}`, `Sentiment: ${ai.sentiment}`, '',
    'Summary:', esc(ai.summary), '', 'AI Draft Reply:', esc(ai.draft_reply), '',
    'Original Customer Message:', esc(r.message), '',
    'Status: AWAITING HUMAN APPROVAL', '',
    'Please review the classification and draft reply before responding to the customer. This workflow does not send customer replies automatically.',
  ].join('\n');
} else {
  slack_text = [
    ':warning: *CUSTOMER MESSAGE – MANUAL REVIEW REQUIRED (AI TRIAGE FAILED)*', '', ...head, '',
    'Fallback classification (NOT AI-verified): category other, urgency medium', '',
    'Reason:', esc(errors.join('; ')), '',
    'Original Customer Message:', esc(r.message), '',
    'Status: NEEDS HUMAN', '',
    'No draft reply was generated. Please handle this message manually. This workflow does not send customer replies automatically.',
  ].join('\n');
}

return [{ json: {
  timestamp: n.received_at, message_id: r.message_id, channel: r.channel, customer_name: r.customer_name,
  customer_email: r.customer_email, order_number: r.order_number,
  category: ok ? ai.category : 'other', urgency: ok ? ai.urgency : 'medium', sentiment: ok ? ai.sentiment : '',
  summary: ok ? ai.summary : '', draft_reply: ok ? ai.draft_reply : '',
  original_message: r.message, status: ok ? 'awaiting_approval' : 'needs_human', error_details,
  escalate, notify: true, errors, slack_text,
}}];
