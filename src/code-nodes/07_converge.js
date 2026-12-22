/**
 * Merge the invalid-input path and the AI path, and select the target Slack channel
 * from 'Config - Edit Me'.
 */
const cfg = $('Config - Edit Me').first().json;
const SUPPORT_CHANNEL_ID = cfg.supportChannelId;
const ESCALATION_CHANNEL_ID = cfg.escalationChannelId || '';
const src = ['Prepare Invalid Record', 'Validate AI Output'].find(name => $(name).isExecuted);
const rec = $(src).first().json;
const logFailed = !!($input.first().json || {}).error;
let slack_text = rec.slack_text;
if (logFailed) slack_text += '\n\n:warning: Logging to Customer_Message_Triage_Log FAILED - this message is not in the log.';
return [{ json: {
  ...rec, slack_text,
  log_status: logFailed ? 'failed' : 'ok',
  slack_channel_id: (rec.escalate && ESCALATION_CHANNEL_ID) ? ESCALATION_CHANNEL_ID : SUPPORT_CHANNEL_ID,
}}];
