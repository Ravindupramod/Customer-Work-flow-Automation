# Testing

Everything below can be repeated by anyone with Node.js 22+. **No npm dependencies** are needed except for the end-to-end tests, which download a pinned n8n.

| Layer | Command | Checks | Time | Needs |
|---|---|---|---|---|
| Code/workflow sync | `npm run check:sync` | 10 Code nodes | < 1 s | nothing |
| Static safety rules | `npm run validate` | **32** rules | < 1 s | nothing |
| Unit + consistency tests | `npm run test:unit` | **130** tests | ~1 s | nothing |
| Full-system (end-to-end) | `npm run test:e2e` | **127** checks | ~1 min (+ first-time n8n install, several minutes) | network for the first install; ports 5678 and 9000 free |

`npm test` runs the first three. In total **289 automated checks** (130 + 32 + 127) plus the 10-node sync check.

## 1. Static safety rules (`scripts/validate-workflow.js`)

Scans the exported workflow file. The rules encode the project's promises: **no customer-facing node type**; the **only** outbound web target is the AI provider;
Slack nodes post to channels only; Code nodes make no network calls; the webhook answer never includes the draft; both webhooks require Header Auth and answer through a Respond node;
every Data Table / HTTP / Slack node continues on error; lookups always output data; the retry loop exists and doubles its delay; the LLM call has a 30 s time-out;
no secret-looking strings; credential ids and the table id are placeholders; the crash-alert channel placeholder is alphanumeric; all connections are valid; every node is reachable; every IF node has both branches wired.

`tests/unit/validator.test.js` proves these rules **can fail**: it mutates the workflow (adds an e-mail node, removes authentication, leaks a key, cuts the retry loop, ...) and checks that the validator rejects each mutation.

## 2. Unit and consistency tests (`tests/unit/`)

| File | Tests | Covers |
|---|---|---|
| `logic.test.js` | 61 | The original checks for all ten Code nodes: validation, duplicate decision, request building, retry decisions, AI-answer validation, Slack escaping, response codes, review transitions |
| `edge-cases.test.js` | 39 | Escalation and channel routing, boundaries (5 000 / 200 characters), empty-payload handling, marker defanging, model from config, status-code logic, every non-`failed` status counting as processed |
| `validator.test.js` | 14 | The validator rejects unsafe or broken workflows |
| `repo.test.js` | 16 | Log schema matches what the workflow writes; examples valid; scripts and required files exist; PDF is a real PDF; no secret-looking strings anywhere |

The Code nodes are run **outside n8n** by `tests/unit/harness.js`, which supplies stand-ins for `$input`, `$json`, `$('Node')`, `$execution` and `$runIndex`.

## 3. Full-system tests (`tests/e2e/`)

`npm run test:e2e` does the following, from a clean state, every time:

1. Installs the pinned n8n (`2.35.7`; override with `E2E_N8N_VERSION`) into `.e2e/` (once) and starts it with a fresh data folder. It **refuses to run** if the port is already in use, so it can never test an unknown server.
2. Starts simulated services in-process: an **AI** (Anthropic-shaped tool-use replies; modes for 401, 429, 503, time-out, broken JSON, bad values, missing fields, truncation, hostile text) and a **Slack** (records posts; can refuse them).
3. Creates a real owner, a real **Data Table**, and real credentials through n8n's REST API.
4. Builds a test copy of `workflow/customer_message_triage.workflow.json`, changing only environment values (table id, credentials, channel ids, AI address, 3 s AI time-out; Slack nodes become calls to the simulated Slack with identical error handling), imports it, publishes it, and makes it its own error workflow.
5. Runs the suites below against the real webhooks and inspects the real table.
6. Repeats with the **real Slack nodes** (fake token) to prove n8n accepts their settings.

| Suite | Checks | What it proves |
|---|---|---|
| `samples` | 43 | The six sample messages (category, urgency, escalation, log contents, Slack text and **channel routing: the complaint goes to the escalation channel**), AI request details (key, version header, model, forced tool), duplicate detection, and eight review-endpoint cases with the resulting log rows |
| `matrix` | 61 | 21 simultaneous failure and edge cases (bad input, AI problems with exact call counts and retry waits, Slack failure, hostile text, injection), log rows and reasons, "invalid input never reaches the AI", empty body, 5 001 / 5 000 character messages, corrected resend, `needs_human` counts as processed, token checks, plain-text and list bodies, broken JSON (422) |
| `special` | 4 | A deliberately crashing workflow triggers the crash alert (failed node, workflow, link, escaped error text) |
| `slack-real` | 4 | With the real Slack nodes: publishes, processes, reports the failed post correctly |
| `examples` | 15 | The shipped `examples/send-samples.sh` works against the running workflow (six samples, three invalid examples, review example, duplicate, helpful error when unconfigured) |

Options: `--skip-install`, `--only=samples,matrix`. Environment: `E2E_DIR` (install/data folder, default `.e2e`), `E2E_PORT` (5678), `E2E_MOCK_PORT` (9000), `E2E_N8N_VERSION`.

## Results

Unit and consistency tests, static rules and sync check: all pass. Full-system tests: **127 of 127** (`samples` 43, `matrix` 61, `special` 4, `slack-real` 4, `examples` 15), executed twice in a row with identical results (about one minute each).

## What these tests do **not** prove

| Not verified | Why | How to close the gap |
|---|---|---|
| Quality of a **real** AI model's classifications and drafts | The simulated AI returns prepared answers; they test the plumbing, not a model | Run the six sample messages with live credentials ([SETUP.md](SETUP.md), first-day checklist) |
| **Real Slack delivery** (permissions, channel membership, rendering) | The test machine cannot reach Slack; only acceptance of the node settings is proven | Same checklist |
| n8n versions other than **2.35.7** | Only the pinned version is tested | Run `E2E_N8N_VERSION=<version> npm run test:e2e` (CI also runs weekly) |
| Simultaneous identical requests | Duplicate detection is not atomic | Known limit; add a lock if bursts are expected |
| Load and log growth | No volume testing | Test with your expected volume |

## Defects the tests found

| Defect | Where | Fix |
|---|---|---|
| Slack failure returned HTTP 200 although the row was `needs_human` | Workflow (`Build Response`) | Effective status is decided first; the answer is now 202 |
| n8n refused to publish the workflow | Workflow (crash-alert placeholder had underscores) | Placeholder is `C0REPLACEME` |
| Tests could hit a stale n8n on the same port; harness started before n8n's REST API was ready; a synchronous subprocess froze the simulated services | Test harness only | Port guard, readiness wait, asynchronous subprocess |
