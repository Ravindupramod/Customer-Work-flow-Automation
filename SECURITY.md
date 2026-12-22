# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for a security problem. Report it privately to the maintainers (use your hosting platform's
private vulnerability reporting, or contact the maintainer directly) with: what you found, steps to reproduce, and the n8n version.
You will get an acknowledgement and a plan; please allow a reasonable time to fix before disclosure.

## Security design

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#security-design-summary). In short:

| Risk | Safeguard |
|---|---|
| The AI contacts a customer | No sending nodes (enforced by `npm run validate`); every draft needs human review; the draft is never returned by the webhook |
| Prompt injection in customer text | Text marked as data, marker look-alikes removed, fixed answer form, answer re-validated in code, human review |
| Slack mass-mentions / link tricks | All customer- and AI-supplied text is HTML-escaped before posting |
| Unauthorised callers | Header Auth on both webhooks |
| Secret leakage | Keys live only in n8n credentials; the repository holds placeholders; a validator rejects secret-looking strings |
| Oversized input | 5 000-character message limit, 200-character limit on other fields |
| Lost messages | Early log row, unique `INVALID-` references, `needs_human` on every downstream failure, crash alert |

## Operator responsibilities

- Choose a long random webhook token and rotate it if it leaks; restrict who can call the **review** address.
- Treat the log table as personal data (names, e-mail addresses, message text): apply retention and access controls.
- Restrict access to the n8n project and its credentials.

## Known limits

Prompt-level defences reduce but cannot eliminate wrong classifications or misleading drafts, which is why human review is mandatory.
Duplicate detection is not atomic for simultaneous identical requests. Broken JSON declared as JSON is refused by n8n before the workflow can log it.
