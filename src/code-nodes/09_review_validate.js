const DECISIONS = ['approved', 'rejected', 'needs_revision'];
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
let b = $input.first().json.body;
if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
const errors = [];
if (!isObj(b)) { errors.push('Body must be a JSON object'); b = {}; }
const s = v => (typeof v === 'string' ? v.trim() : '');
const message_id = s(b.message_id), decision = s(b.decision), reviewer = s(b.reviewer);
if (!message_id) errors.push('message_id is required');
if (!DECISIONS.includes(decision)) errors.push('decision must be one of: ' + DECISIONS.join(', '));
if (!reviewer || reviewer.length > 100) errors.push('reviewer is required (max 100 chars)');
return [{ json: {
  valid: errors.length === 0, message_id, decision, reviewer, reviewed_at: new Date().toISOString(),
  http_status: 400, response_body: { success: false, errors },
}}];
