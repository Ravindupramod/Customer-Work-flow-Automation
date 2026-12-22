# Full-system (end-to-end) tests

`npm run test:e2e` imports the delivered workflow into a **real n8n** (pinned version, installed on first use into `.e2e/`),
with a real Data Table, real credentials and real webhooks. Only the AI provider and Slack are simulated (`lib/mock-server.js`).

- `run.js` - orchestrator (install, start, provision, deploy, run suites, report)
- `lib/` - config, n8n installer/starter/API client, simulated services, test-workflow builder, helpers
- `suites/` - `samples`, `matrix`, `special` (crash alert), `slack-real`, `examples`

Full description, options and what is *not* proven: [../../docs/TESTING.md](../../docs/TESTING.md).
