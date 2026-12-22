# Contributing

Thanks for helping to improve the workflow. The project values **reliability, transparency, maintainability and safe human oversight**
over cleverness - please keep changes in that spirit.

## Ground rules (never break these)

1. **The AI must never contact a customer.** No e-mail, SMS, social-media or helpdesk node may be added. `npm run validate` fails if one appears.
2. **Every failure must leave a status, a log row and (where possible) a Slack alert.** Do not add paths that can drop a message silently.
3. **Customer text and AI output are untrusted.** Keep the validation, the marker handling and the Slack escaping.
4. **No secrets in the repository.** Credentials stay in n8n; the workflow file holds placeholders only.

## Setup

Node.js 22 or newer. There are **no npm dependencies** to install.

```bash
npm test            # sync check + workflow validation + unit tests (a few seconds)
npm run test:e2e    # full-system tests in a real n8n (first run downloads n8n; several minutes)
```

## Changing a Code node

The ten Code nodes are kept as readable files in `src/code-nodes/` and embedded in `workflow/customer_message_triage.workflow.json`.

1. Edit the file in `src/code-nodes/` (the file name -> node mapping is in `src/code-nodes/manifest.json`).
2. `npm run sync` - copies the sources into the workflow file.
3. Add or update unit tests in `tests/unit/` (see `tests/unit/harness.js` to run a node outside n8n).
4. `npm test`, then `npm run test:e2e` for anything that changes behaviour.

`npm run check:sync` (part of `npm test` and CI) fails if the two ever differ.

## Changing nodes, connections or settings

Edit the workflow in n8n, **export** it, and replace `workflow/customer_message_triage.workflow.json`. Before committing:

- Re-insert placeholders: credential ids `REPLACE`, Data Table id `REPLACE_WITH_TABLE_ID`, channel ids `REPLACE_WITH_SLACK_CHANNEL_ID` / `C0REPLACEME`, empty `escalationChannelId`.
  Slack channel ids must be letters and digits only.
- Keep node names: tests, docs and Code nodes refer to nodes by name.
- Run `npm run sync` (in case the export reformatted a Code node), `npm test` and `npm run test:e2e`.

## Tests

| Layer | Command | Needs |
|---|---|---|
| Sync + static validation | `npm run check:sync && npm run validate` | nothing |
| Unit tests | `npm run test:unit` | nothing |
| End-to-end | `npm run test:e2e` | network access for the first npm install of n8n; ports 5678 and 9000 free |

Every behaviour change needs a test. Prefer a unit test; add an end-to-end case when the behaviour depends on n8n itself
(webhooks, Data Table upsert, retries, error workflow).

## Documentation

The PDF is built from `docs/Customer_Message_Triage_Documentation.tex` (`npm run docs`; needs `pdflatex`).
Keep the numbers in the docs (node counts, test counts) in step with the code; `docs/TESTING.md` states the current counts.

## Commit and pull-request style

- Small, focused commits with an imperative summary ("Reject messages over 5000 characters").
- Describe *why*, and which test proves it. Update `CHANGELOG.md` under **Unreleased**.
