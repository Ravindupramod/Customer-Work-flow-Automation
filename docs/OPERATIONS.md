# Operations guide

For the support team and operators.

## Reading the Slack message

| # | What it shows | What it means for you |
|---|---|---|
| 1 | `ESCALATION - HIGH-PRIORITY COMPLAINT` | Only for a complaint with high urgency. Look at these first |
| 2 | `CUSTOMER MESSAGE - AI TRIAGE` | Notification type (others: *Manual review required*, *Invalid input*) |
| 3 | Message ID, Customer, Customer Email, Channel, Order Number | Who wrote and which order. A dash means "not supplied" |
| 4 | Category, Urgency, Sentiment | The AI's classification - a suggestion; change it if you disagree |
| 5 | Summary | One sentence to grasp the issue |
| 6 | AI Draft Reply | A suggestion. **It has not been sent.** Review, correct, personalise |
| 7 | Original Customer Message | Exactly what the customer wrote. Always compare the draft against it |
| 8 | `Status: AWAITING HUMAN APPROVAL` | A person must act. Nothing happens automatically |

## Statuses

| Status | Meaning | What the team does |
|---|---|---|
| `received` | Accepted; being analysed (seconds). If it stays, the run was interrupted | Check the run in n8n's execution history |
| `awaiting_approval` | AI draft ready, team notified | Review, handle the customer, then record a decision |
| `approved` | A reviewer accepted the classification and draft | Nothing further in the system; the agent sends the reply normally |
| `rejected` | A reviewer rejected the draft | The agent writes their own reply |
| `needs_revision` | A reviewer asked for changes | Revise, then record a final decision |
| `needs_human` | The AI step or the Slack post failed. No draft, or nobody was notified | Handle manually; read `error_details` in the log |
| `failed` | The incoming data was invalid; nothing was analysed | Ask the sending system's owner to fix the data |

## Recording a decision

Approving **only** changes the status and stores the reviewer and time. The agent still sends the reply through the normal customer-service tool.

```bash
curl -X POST https://YOUR-N8N/webhook/customer-message-review \
  -H "Content-Type: application/json" -H "X-Webhook-Token: YOUR_TOKEN" \
  -d '{"message_id":"MSG-1005","decision":"approved","reviewer":"Priya"}'
```

`decision` is `approved`, `rejected` or `needs_revision`. A decision is accepted only while the row is `awaiting_approval` or `needs_revision`;
`approved` and `rejected` are final, and `needs_human` rows are handled manually (edit the row in the data table if you need to reset one).
Most teams let an administrator wrap this request in a small form or a Slack shortcut.

## Suggested daily routine

1. Start with messages carrying the escalation banner.
2. Work through the rest by urgency: high, medium, low.
3. Filter the log for `needs_human` and handle every row manually.
4. Filter the log for `failed` and report data problems to the owner of the sending system.
5. After replying to a customer, record the decision so the log shows who handled it.

## Troubleshooting

| What you see | What it usually means | What to do |
|---|---|---|
| Answer `403` | Token does not match the Header Auth credential | Compare header name and value on both sides |
| Answer `404` | Workflow not published, or test address used without listening | Publish, or start the test listener |
| Answer `422` "Failed to parse request body" | Broken JSON sent with a JSON content type (n8n refuses it before the workflow starts) | Fix the sender |
| Cannot publish: Slack channel invalid | A placeholder, or an id with underscores | Use the real channel id (letters and digits) |
| Data Table node: table not found | Table not re-selected after import | Select `Customer_Message_Triage_Log` again |
| Answer `202`, `notification: "failed"` | Slack refused the post: token, scope, channel, or app not in channel | Fix Slack settings; the row is already `needs_human` |
| `needs_human`, "authentication/permission error" | Wrong or missing AI key | Correct the `x-api-key` credential |
| `needs_human`, "Malformed LLM output" | Model did not follow the answer format | Check the model name in `Config - Edit Me`; read the excerpt in `error_details` |
| Request takes over a minute | AI failing, retries running (5, 10, 20 s) | Check the AI provider's status |
| Answered `duplicate` unexpectedly | A row with that id exists and is not `failed` | Delete the row or send a new id |
| No alert when the workflow crashes | Error-workflow setting missing | Workflow settings -> Error workflow -> this workflow |
| Escalations go to the normal channel | `escalationChannelId` is empty | Set it in `Config - Edit Me` |

## Data protection

The log stores customer names, e-mail addresses and message text. Apply your retention rules, restrict access to the n8n project that owns the table,
and limit who may call the review address.
