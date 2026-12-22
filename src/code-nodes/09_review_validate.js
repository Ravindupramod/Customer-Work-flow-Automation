/**
 * Validate the human review decision payload.
 * Never throws; returns validation status and normalized fields.
 */
const DECISIONS = ['approved', 'rejected', 'needs_revision'];
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const trimString = v => (typeof v === 'string' ? v.trim() : '');

let body = $input.first().json.body;
if (typeof body === 'string') {
  try {
    body = JSON.parse(body);
  } catch (e) {
    body = null;
  }
}

const errors = [];
if (!isObj(body)) {
  errors.push('Body must be a JSON object');
  body = {};
}

const message_id = trimString(body.message_id);
const decision = trimString(body.decision);
const reviewer = trimString(body.reviewer);

if (!message_id) errors.push('message_id is required');
if (!DECISIONS.includes(decision)) errors.push('decision must be one of: ' + DECISIONS.join(', '));
if (!reviewer || reviewer.length > 100) errors.push('reviewer is required (max 100 chars)');

return [{
  json: {
    valid: errors.length === 0,
    message_id,
    decision,
    reviewer,
    reviewed_at: new Date().toISOString(),
    http_status: 400,
    response_body: { success: false, errors },
  },
}];
