/**
 * Normalize & validate the inbound triage webhook payload.
 * Never throws; always returns exactly one item.
 */
const MAX_MESSAGE_CHARS = 5000;
const MAX_FIELD_CHARS = 200;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const errors = [];
const warnings = [];

let body = $input.first().json.body;
if (typeof body === 'string') {            // e.g. sender used text/plain
  try { body = JSON.parse(body); } catch (e) { errors.push('Request body is not valid JSON'); body = {}; }
}
if (!isObj(body)) {
  if (!errors.length) errors.push('Request body must be a JSON object');
  body = {};
}

function required(name, v, allowNumber) {
  if (v === undefined || v === null) { errors.push(`${name} is missing`); return ''; }
  if (allowNumber && typeof v === 'number' && Number.isFinite(v)) v = String(v);
  if (typeof v !== 'string') { errors.push(`${name} must be a string (got ${Array.isArray(v) ? 'array' : typeof v})`); return ''; }
  const t = v.trim();
  if (!t) errors.push(`${name} is empty`);
  return t;
}
function optional(name, v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number' && Number.isFinite(v)) v = String(v);
  if (typeof v !== 'string') { warnings.push(`${name} ignored (unexpected type ${typeof v})`); return ''; }
  return v.trim().slice(0, MAX_FIELD_CHARS);
}

const message_id = required('message_id', body.message_id, true);
const message = required('message', body.message, false);
if (message_id.length > MAX_FIELD_CHARS) errors.push(`message_id exceeds ${MAX_FIELD_CHARS} characters`);
if (message.length > MAX_MESSAGE_CHARS) errors.push(`message exceeds ${MAX_MESSAGE_CHARS} characters`);

let raw_excerpt = '';
try { raw_excerpt = JSON.stringify(body).slice(0, 1500); } catch (e) { raw_excerpt = '[unserialisable]'; }

return [{ json: {
  valid: errors.length === 0,
  errors, warnings,
  received_at: new Date().toISOString(),
  execution_id: String($execution.id),
  raw_excerpt,
  record: {
    message_id, message,
    channel: optional('channel', body.channel),
    customer_name: optional('customer_name', body.customer_name),
    customer_email: optional('customer_email', body.customer_email),
    order_number: optional('order_number', body.order_number),
  },
}}];
