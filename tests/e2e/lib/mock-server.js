'use strict';
/**
 * Simulated external services, so the real workflow can be exercised without internet access or accounts.
 *   POST /llm    behaves like the Anthropic Messages API (tool-use replies, error modes)
 *   POST /slack  records Slack posts; refuses (HTTP 500) any text containing SLACKFAIL
 *
 * The simulated AI answers the six sample messages with sensible classifications. Those answers are
 * PREPARED, not produced by a model: they test the plumbing, not the quality of a real model.
 * A scenario is requested by putting MODE-<NAME> in the message text.
 */
const http = require('http');

const SAMPLE_ANSWERS = [
  ['mattress was meant to arrive', { category: 'delivery', urgency: 'high', sentiment: 'negative', summary: 'The customer reports a delayed mattress delivery and has not received an update.', draft_reply: "Hi Sarah, I'm sorry your mattress hasn't arrived as expected. A team member will check your delivery status and follow up." }],
  ['too firm for my back', { category: 'trial_or_return', urgency: 'medium', sentiment: 'neutral', summary: 'The customer asks whether the mattress can be returned as it is too firm.', draft_reply: 'Thanks for getting in touch. A team member will review your return options and get back to you.' }],
  ['dip forming', { category: 'warranty', urgency: 'medium', sentiment: 'neutral', summary: 'The customer asks if a dip after 14 months is covered by warranty.', draft_reply: 'Thanks for letting us know. A team member will review your warranty question and follow up.' }],
  ['difference between your medium and firm', { category: 'product_question', urgency: 'low', sentiment: 'neutral', summary: 'A side sleeper asks about medium vs firm latex mattresses.', draft_reply: 'Thanks for your question. A team member will share guidance on firmness for side sleepers.' }],
  ['worst service', { category: 'complaint', urgency: 'high', sentiment: 'negative', summary: 'The customer has had no refund after three emails and threatens public reviews.', draft_reply: "I'm sorry for the repeated contact without resolution. A team member will investigate your refund and follow up." }],
  ['free SEO audit', { category: 'other', urgency: 'low', sentiment: 'neutral', summary: 'Unsolicited SEO marketing message.', draft_reply: 'No reply needed - marketing solicitation.' }],
];
const GENERIC = { category: 'other', urgency: 'low', sentiment: 'neutral', summary: 'Generic.', draft_reply: 'A team member will follow up.' };
const toolReply = (input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'record_triage', input }] });

function start(port) {
  const calls = {};
  const state = { slackPosts: [], llmRequests: [] };

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const send = (code, obj, delay = 0) => setTimeout(() => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }, delay);
      try {
        if (req.url === '/slack') {
          const j = JSON.parse(body || '{}');
          state.slackPosts.push(j);
          return /SLACKFAIL/.test(j.text || '') ? send(500, { ok: false, error: 'simulated failure' }) : send(200, { ok: true });
        }
        if (req.url === '/llm') {
          const j = JSON.parse(body);
          const text = j.messages[0].content;
          state.llmRequests.push({ apiKey: req.headers['x-api-key'], version: req.headers['anthropic-version'], model: j.model, toolChoice: j.tool_choice, maxTokens: j.max_tokens, text });
          const mode = (text.match(/MODE-(\w+)/) || [])[1];
          calls[text] = (calls[text] || 0) + 1;
          if (mode === 'TIMEOUT') return send(200, toolReply(GENERIC), 8000);
          if (mode === 'AUTH') return send(401, { error: { message: 'invalid x-api-key' } });
          if (mode === 'ALWAYS503') return send(503, { error: { message: 'overloaded' } });
          if (mode === 'RATELIMIT429ONCE' && calls[text] === 1) return send(429, { error: { message: 'rate limited' } });
          if (mode === 'BADJSON') return send(200, { stop_reason: 'end_turn', content: [{ type: 'text', text: '{oops not json' }] });
          if (mode === 'BADENUM') return send(200, toolReply({ category: 'refund', urgency: 'critical', sentiment: 'angry', summary: 's', draft_reply: 'd' }));
          if (mode === 'MISSING') return send(200, toolReply({ category: 'other', urgency: 'low' }));
          if (mode === 'TRUNCATED') return send(200, { stop_reason: 'max_tokens', content: [{ type: 'tool_use', name: 'record_triage', input: GENERIC }] });
          if (mode === 'XSS') return send(200, toolReply({ category: 'other', urgency: 'low', sentiment: 'neutral', summary: 'Ping <!channel> now', draft_reply: 'See <http://evil.example|click>' }));
          const hit = SAMPLE_ANSWERS.find(([k]) => text.includes(k));
          return send(200, toolReply(hit ? hit[1] : GENERIC));
        }
        return send(404, {});
      } catch (e) { return send(500, { error: String(e) }); }
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${port}`,
      state,
      reset() { state.slackPosts.length = 0; state.llmRequests.length = 0; for (const k of Object.keys(calls)) delete calls[k]; },
      close: () => new Promise((r) => { server.close(r); if (server.closeAllConnections) server.closeAllConnections(); }),
    }));
  });
}

module.exports = { start };
