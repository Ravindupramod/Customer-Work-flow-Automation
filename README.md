# Customer Message Triage - AI drafts, people decide

[English](README.md) | [日本語 (Japanese)](README.ja.md)

An [n8n](https://n8n.io) workflow that receives customer messages through a secure webhook, validates them, asks an AI model to classify
**category, urgency and sentiment** and to write a **draft reply**, posts the result to an internal **Slack** channel for review, and records everything in an **audit log**.

> **The golden rule: the AI never contacts a customer.** Every reply is only a draft. A person reviews it and sends it through the normal customer-service process.
> The workflow contains no e-mail, SMS, social-media or helpdesk node (a validator enforces this), and "approved" is just a status.

## Highlights

- **Safe by design** - no sending capability; human approval for every draft; the webhook answer never contains the draft; prompt-injection defences; Slack text escaped.
- **Never loses a message** - invalid input is logged as `failed`, AI failures become `needs_human`, Slack failures are recorded, unexpected crashes raise an alert.
- **Reliable** - temporary AI errors are retried (5, 10, 20 s); duplicates are detected; every message is its own run, so one failure never blocks another.
- **Auditable** - one log row per message with status, classification, draft, reasons, reviewer and time.
- **Tested** - 289 automated checks (130 unit/consistency, 32 static safety rules, 127 full-system tests in a real n8n).
- **Documented** - a 59-page PDF for non-technical and technical readers, plus concise Markdown guides.

## How it works

```mermaid
flowchart LR
    A[Customer Message<br/>POST /webhook/customer-message-triage] --> B[Header Auth & Validate]
    B -->|Invalid| C[Log 'failed' & Slack Alert<br/>HTTP 400]
    B -->|Valid| D{Duplicate?}
    D -->|Yes| E[Return 'duplicate'<br/>HTTP 200]
    D -->|No| F[Log 'received']
    F --> G[Anthropic LLM<br/>up to 3 retries]
    G --> H[Validate AI Output]
    H -->|OK| I[Save Log 'awaiting_approval'<br/>& Notify Slack]
    H -->|Failed| J[Save Log 'needs_human'<br/>& Notify Slack]
    I --> K[Respond HTTP 200<br/>no draft in response]
    J --> L[Respond HTTP 202]
    M[Reviewer<br/>POST /webhook/customer-message-review] --> N[Update Status:<br/>approved / rejected / needs_revision<br/>nothing sent to customer]
```

Statuses: `received` -> `awaiting_approval` -> `approved` / `rejected` / `needs_revision`; plus `needs_human` (AI or Slack failed) and `failed` (invalid input).
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the fourteen steps and [docs/API.md](docs/API.md) for the two web interfaces.

## Quick start

**1. Check the repository** (Node.js 22+, nothing to install):

```bash
npm test          # sync check + 32 safety rules + 130 unit tests, a few seconds
```

**2. Install the workflow** - follow [docs/SETUP.md](docs/SETUP.md) (about 10 minutes): create the log table
([schema](data-table/Customer_Message_Triage_Log.schema.json)), three credentials (Slack, webhook token, AI key), import
[`workflow/customer_message_triage.workflow.json`](workflow/customer_message_triage.workflow.json), re-select the table in the six Data Table nodes, edit `Config - Edit Me`, publish.

**3. Try it:**

```bash
export N8N_BASE_URL=https://your-n8n.example.com
export N8N_WEBHOOK_TOKEN=<your webhook token>
./examples/send-samples.sh        # the six sample messages + three invalid examples
```

**4. Reproduce the full-system tests** (downloads a pinned n8n on the first run, then about one minute):

```bash
npm run test:e2e
```

## Repository layout

```
workflow/                 the importable n8n workflow (customer_message_triage.workflow.json)
src/code-nodes/           readable sources of the 10 Code nodes (+ manifest.json); embedded in the workflow
scripts/                  sync-code-nodes.js, validate-workflow.js, build-docs.sh
tests/unit/               130 unit + consistency tests (node:test, no dependencies)
tests/e2e/                full-system tests: n8n installer, simulated AI and Slack, suites
examples/                 sample requests and send-samples.sh
data-table/               schema of the log table
docs/                     SETUP, OPERATIONS, ARCHITECTURE, API, TESTING (Markdown) + the PDF documentation (.tex + .pdf)
.github/                  CI workflow, issue and pull-request templates
```

## Configuration

Everything an administrator changes is in the `Config - Edit Me` node: `supportChannelId`, optional `escalationChannelId` (escalated complaints go there), `llmModel`
(default `claude-sonnet-5-5`). Credentials (Slack, webhook token, AI key) live in n8n; the repository contains placeholders only.
Provider-specific AI code is limited to three nodes (see [docs/SETUP.md](docs/SETUP.md#using-another-ai-provider)).

## Documentation

| Document | For |
|---|---|
| [Project Report (PDF)](docs/Customer_Message_Triage_Project_Report.pdf) | Everyone: plain-language overview, worked example, 14 step cards, operations, safety, testing, technical reference |
| [docs/SETUP.md](docs/SETUP.md) | Administrators |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Support team: reading the Slack message, statuses, recording decisions, troubleshooting |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Developers: steps, design decisions, security design |
| [docs/API.md](docs/API.md) | Integrators: request/answer formats and codes |
| [docs/TESTING.md](docs/TESTING.md) | Everyone: what was tested, how to repeat it, what is **not** proven |

## Verification status

| Area | Status |
|---|---|
| Workflow structure and safety rules | Verified automatically (32 rules; 10/10 Code nodes in sync) |
| Code logic | Verified (130 unit/consistency tests) |
| Behaviour inside a real n8n 2.35.7 (webhooks, Data Table, retries, error workflow, escalation routing, examples) | Verified (127 checks; run twice with identical results) |
| Real Slack nodes | Settings accepted and failure path verified; **actual delivery to a Slack workspace not tested** |
| **Classification quality of a live AI model** | **Not verified** - the tests use a simulated AI. Run the first-day checklist in [docs/SETUP.md](docs/SETUP.md) |

## Known limitations

Broken JSON sent with a JSON content type is refused by n8n (422) before the workflow can log it; the sender waits for the whole retry sequence (up to about 155 s);
duplicate detection is not atomic for simultaneous identical requests; Slack Approve/Reject buttons are not built (a review endpoint records decisions instead);
the log holds personal data and needs retention and access rules. Details: PDF chapter 12 and [SECURITY.md](SECURITY.md).

## Author & License

- **Author:** Ravindu Pramod Gajasinghe
- **Contributing, Security & License:** [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md) · [MIT License](LICENSE)
