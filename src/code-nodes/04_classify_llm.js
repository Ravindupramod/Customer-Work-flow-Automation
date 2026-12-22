/**
 * Classify the LLM HTTP response into 'ok', 'retry', or 'failed'.
 * $runIndex counts passes through this node in the retry loop (0, 1, 2, 3).
 */
const MAX_RETRIES = 3;
const res = $input.first().json || {};
const attempt = $runIndex;               // 0 = first call
const status = res.statusCode;
const errText = e => (typeof e === 'string' ? e : (e && (e.message || e.description)) || JSON.stringify(e) || '').slice(0, 200);

let state, reason = '';
if (res.error && status === undefined) {          // timeout / DNS / connection reset
  state = 'retry'; reason = 'Request error or timeout: ' + errText(res.error);
} else if (status >= 200 && status < 300) {
  state = 'ok';
} else if (status === 408 || status === 429 || status >= 500) {   // 529 = overloaded
  state = 'retry'; reason = `Temporary LLM error (HTTP ${status})`;
} else if (status === 401 || status === 403) {
  state = 'failed'; reason = `LLM authentication/permission error (HTTP ${status}) - check the credential`;
} else {
  state = 'failed'; reason = `LLM request rejected (HTTP ${status}): ${errText(res.body && res.body.error ? res.body.error : res.body)}`;
}
if (state === 'retry' && attempt >= MAX_RETRIES) {
  state = 'failed'; reason += ` - gave up after ${MAX_RETRIES} retries`;
}
return [{ json: { llm_state: state, llm_reason: reason, llm_status: status ?? null, llm_body: res.body ?? null, attempts: attempt + 1 } }];
