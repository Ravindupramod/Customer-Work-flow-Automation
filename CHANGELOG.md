# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.1.0] - 2026-12-22

Complete repository around the 1.0.0 workflow. **The workflow itself is unchanged.**

### Added
- Repository structure: `workflow/`, `src/code-nodes/`, `scripts/`, `tests/`, `examples/`, `data-table/`, `docs/`, CI and templates.
- `scripts/sync-code-nodes.js` - keeps the readable Code-node sources and the workflow file identical (`npm run sync`, `npm run check:sync`).
- `scripts/validate-workflow.js` - 32 static safety and structure rules (no customer-facing node, secrets, authentication, error handling, connections, ...).
- 130 unit and consistency tests on Node's built-in test runner, including tests proving the validator rejects unsafe workflows.
- One-command full-system tests (`npm run test:e2e`): installs a pinned n8n, simulated AI and Slack, real Data Table; **127 checks**, now also covering the escalation channel, empty body, over-long and maximum-length messages, truncated AI answers, `needs_human` duplicates, the real Slack nodes and the example requests.
- Example requests and `examples/send-samples.sh`; log-table schema; Markdown guides (setup, operations, architecture, API, testing).
- GitHub Actions CI (tests, end-to-end, PDF build), issue and pull-request templates, SECURITY, CONTRIBUTING, LICENSE (MIT).

### Changed
- PDF documentation updated to v1.1: current test counts, escalation-channel routing now verified, repository layout and version history.

## [1.0.0] - 2026-11-15

### Added
- n8n workflow `Customer Message Triage`: Header-Auth webhook, validation, duplicate detection, early log row, AI analysis through a forced tool schema with retries (5/10/20 s), output validation with a safe fallback, Slack notification with escalation banner, audit log (Data Table upsert), review endpoint with status transitions and reviewer tracking, crash alert lane.
- PDF documentation (plain-language guide, 14 step cards, operations, safety, testing, technical reference).
- 61 unit checks and end-to-end suites run against a real n8n 2.35.7.

### Fixed (found by testing before release)
- Slack failure now answers 202 (was 200) while the row is `needs_human`.
- Crash-alert Slack channel placeholder changed to `C0REPLACEME` so n8n can publish the workflow.
