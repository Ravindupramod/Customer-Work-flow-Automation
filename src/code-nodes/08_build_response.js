/**
 * Build the HTTP response for the triage webhook.
 * The draft reply is deliberately excluded from the response payload.
 */
const rec = $('Converge Record').first().json;
const notifFailed = $('Data Table - Log Notification Failure').isExecuted;
const notification = !rec.notify ? 'skipped' : (notifFailed ? 'failed' : 'sent');
// If Slack failed, the log row was set to needs_human, so the effective status is needs_human too.
const status = (notifFailed && rec.status === 'awaiting_approval') ? 'needs_human' : rec.status;
const http_status = status === 'failed' ? 400 : (status === 'needs_human' ? 202 : 200);
// The draft reply is deliberately NOT returned to the caller.
return [{ json: {
  http_status,
  response_body: {
    success: status === 'awaiting_approval',
    status,
    message_id: rec.supplied_message_id !== undefined ? (rec.supplied_message_id || null) : rec.message_id,
    log_reference: rec.message_id,
    category: rec.category || null, urgency: rec.urgency || null, escalated: !!rec.escalate,
    logged: rec.log_status === 'ok', notification,
    errors: [...(rec.errors || []), ...(notifFailed ? ['Slack notification failed'] : [])],
  },
}}];
