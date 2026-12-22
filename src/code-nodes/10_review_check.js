/**
 * Verify that the target log row exists and is in a reviewable state.
 */
const v = $('Validate Review Decision').first().json;
const row = $input.all().map(i => i.json || {}).find(j => !j.error && j.message_id === v.message_id);

const fail = (http_status, msg, extra = {}) => [{
  json: {
    allowed: false,
    http_status,
    response_body: { success: false, errors: [msg], ...extra },
  },
}];

if (!row) {
  return fail(404, 'No log record found for this message_id');
}
if (!['awaiting_approval', 'needs_revision'].includes(row.status)) {
  return fail(409, `Cannot change status from "${row.status}"`, { current_status: row.status });
}

return [{
  json: {
    allowed: true,
    message_id: v.message_id,
    new_status: v.decision,
    reviewed_by: v.reviewer,
    reviewed_at: v.reviewed_at,
    response_body: {
      success: true,
      message_id: v.message_id,
      status: v.decision,
      reviewed_by: v.reviewer,
      reviewed_at: v.reviewed_at,
      note: 'Internal status only. No reply has been sent to the customer.',
    },
  },
}];
