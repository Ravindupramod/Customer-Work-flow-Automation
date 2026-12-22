/**
 * Determine whether this message_id was already processed.
 * Rows with status "failed" (validation failures) do not count as duplicates.
 */
const n = $('Normalize & Validate Input').first().json;
const items = $input.all().map(i => i.json || {});
const lookupFailed = items.some(j => j.error);
const existing = items.find(j => !j.error && j.message_id === n.record.message_id && j.status !== 'failed');
const warnings = [...n.warnings];
if (lookupFailed) warnings.push('Duplicate check failed (log table unavailable); processing continued');
return [{ json: {
  ...n, warnings,
  is_duplicate: !!existing,
  http_status: 200,
  response_body: {
    success: true, status: 'duplicate', message_id: n.record.message_id,
    existing_status: existing ? existing.status : null,
    message: 'This message_id was already processed. No action taken.',
  },
}}];
