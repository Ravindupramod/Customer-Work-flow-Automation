# The workflow file

`customer_message_triage.workflow.json` is the **importable n8n workflow** (n8n -> Workflows -> Import from file).
It contains 41 nodes: 34 functional nodes and 7 explanatory sticky notes, in six colour-coded lanes (A receive and check, B duplicates and first log row, C AI analysis,
D save/notify/respond, E human review, F crash alert).

## Placeholders you must replace after importing

| Where | Placeholder | Replace with |
|---|---|---|
| Six Data Table nodes | `REPLACE_WITH_TABLE_ID` | Select your `Customer_Message_Triage_Log` table |
| Webhook nodes, LLM node, Slack nodes | credential id `REPLACE` | Attach your credentials (webhook Header Auth, AI-key Header Auth, Slack API) |
| `Config - Edit Me` | `REPLACE_WITH_SLACK_CHANNEL_ID` | Your support channel id (letters and digits only) |
| `Slack - Execution Failure Alert` | `C0REPLACEME` | Your support channel id |

Full procedure: [../docs/SETUP.md](../docs/SETUP.md).

## Editing

Do **not** edit Code nodes directly in this JSON. Edit the files in [`../src/code-nodes/`](../src/code-nodes/) and run `npm run sync`;
`npm run check:sync` and `npm run validate` (both part of `npm test`) guard the result. See [../CONTRIBUTING.md](../CONTRIBUTING.md).
