# Architecture

## The golden rule

> The AI **never** contacts a customer. Its reply is a draft that a person reviews and sends through the normal customer-service process.

Three independent layers enforce it: (1) the workflow contains **no** e-mail/SMS/social/helpdesk node (checked by `npm run validate`);
(2) every draft is created as `awaiting_approval` and "approved" is only a status; (3) the webhook answer **never contains the draft**.

## The fourteen steps

| # | Lane | Step | What happens | Nodes |
|---|---|---|---|---|
| 1 | A | Receive | Header-Auth-protected `POST /webhook/customer-message-triage` | `Webhook - Receive Customer Message` |
| 2 | A | Load settings | Slack channel ids and model name attached | `Config - Edit Me` |
| 3 | A | Clean and check | Trim, convert, validate `message_id` and `message`; optional fields never reject | `Normalize & Validate Input`, `Input Valid?` |
| 4 | A | Invalid input | Logged `failed` as `INVALID-<run>`, Slack alert, answer 400 - the AI is never called | `Prepare Invalid Record` |
| 5 | B | Duplicates | Existing non-`failed` row with the same id -> answer `duplicate`, stop | `Data Table - Find Existing Message`, `Check Duplicate`, `Is Duplicate?` |
| 6 | B | Record receipt | First log row, status `received`, **before** the AI is called | `Data Table - Log Received` |
| 7 | C | Ask the AI | Instructions + customer text marked as data + forced answer form; 30 s limit | `Build LLM Request`, `LLM - Analyse Customer Message` |
| 8 | C | Retry | Temporary errors retried after 5, 10, 20 s (max 3 retries); credential errors are not retried | `Classify LLM Result`, `Retry LLM?`, `Wait - Backoff` |
| 9 | C | Check the answer | Six checks; failure -> fallback `other`/`medium`, no draft, `needs_human`; escalation = complaint + high | `Validate AI Output` |
| 10 | D | Save | Upsert by `message_id` (one row per message); Slack channel chosen | `Data Table - Save Result`, `Converge Record` |
| 11 | D | Notify | Slack post (4 message types); failure -> row `needs_human` | `Notify Team?`, `Slack - Notify Team`, `Slack OK?`, `Data Table - Log Notification Failure` |
| 12 | D | Reply to sender | `200` / `202` / `400` JSON, no draft | `Build Response`, `Webhook Response` |
| 13 | E | Human decision | `POST /webhook/customer-message-review` sets status + reviewer + time | lane E nodes |
| 14 | F | Crash alert | Error Trigger -> Slack alert | `Error Trigger`, `Slack - Execution Failure Alert` |

```
 caller --POST--> [A] auth -> settings -> clean/check --invalid--> log failed -> Slack alert -> 400
                                              |
                                            valid
                                              v
                    [B] duplicate? --yes--> answer "duplicate"
                              |no
                              v
                        log "received"
                              v
                    [C] build request -> AI call <-----(wait 5/10/20 s)----+
                                           |                               |
                                      classify result --temporary error----+
                                           |ok / permanent failure
                                           v
                                  validate the AI answer
                                           v
                    [D] save (update-or-create) -> Slack -> build answer -> 200 / 202
                                                      |
                                                 Slack fails -> row "needs_human"

 reviewer --POST--> [E] check token -> check input -> row exists? -> status allows? -> save decision -> 200
 any unexpected crash --> [F] Error Trigger -> Slack alert
```

## Status lifecycle

```
 new message --valid--> received --AI ok + Slack ok--> awaiting_approval --review--> approved | rejected | needs_revision
      |                    |                                  |                              needs_revision --review--> approved | rejected
      |                    +--AI failed--> needs_human <--Slack failed
      +--invalid--> failed
```

## Design decisions

| Decision | Why |
|---|---|
| HTTP Request node for the AI | One explicit request: visible headers, time-out, body; full status codes make retry logic exact |
| Forced tool call (`record_triage`) | The API returns an object already matching the enum schema; code still re-validates because a schema is not a security boundary |
| Generic Header Auth for the AI key | Works with any key-in-header provider; avoids duplicate headers from a predefined credential |
| Short Code nodes | Validation, parsing and escaping are easy to read and unit-test outside n8n |
| Visible `Config - Edit Me` node | Environment variables can be blocked inside nodes on some installs |
| Data Table **upsert** by `message_id` | One row per message; replays update instead of multiplying |
| Early `received` row | A crash after this point cannot lose the message |
| Unique `INVALID-<run>` ids | Faulty input cannot collide with, or block, a later correct message with the same id |
| One shared save/notify path | Valid and invalid messages are logged and announced identically |
| Draft not returned to the caller | A careless integration cannot forward it to a customer |
| `Continue on error` on Data Table / HTTP / Slack nodes | Failures become explicit statuses instead of silent aborts (enforced by `npm run validate`) |

## Security design (summary)

Prompt-injection defence: customer text is placed between markers and typed look-alikes are removed; the AI can only fill a fixed form;
the answer is re-checked in code; the draft is read by a person next to the original. All customer- and AI-supplied text is HTML-escaped before it
is posted to Slack (no `@channel` pings or link tricks). Both webhooks require Header Auth; keys live only in n8n credentials; the repository holds placeholders.
Residual risk: instructions to an AI reduce but cannot eliminate a wrong classification or misleading draft - which is why every draft needs human review.
