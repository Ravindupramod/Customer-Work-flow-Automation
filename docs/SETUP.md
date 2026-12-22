# Setup guide

For the administrator. Each step ends with a **check** so you know it worked before moving on.

## Prerequisites

| You need | Details |
|---|---|
| n8n | A recent version with **Data tables** (tested on **2.35.7**). Permission to create credentials and import workflows |
| AI provider | An API key. The workflow is written for the **Anthropic Messages API** (see *Using another AI provider* below) |
| Slack | Permission to install an app with a bot token and the `chat:write` scope |
| This repository | `workflow/customer_message_triage.workflow.json` is the file you import |

## Procedure

1. **Create the log table.** In n8n open **Data tables** and create `Customer_Message_Triage_Log` with the 16 text columns listed in
   [`data-table/Customer_Message_Triage_Log.schema.json`](../data-table/Customer_Message_Triage_Log.schema.json).
   *Check:* the table exists and shows 16 columns.
2. **Create three credentials.**
   - **Slack API** - bot token with the `chat:write` scope.
   - **Header Auth** for the webhooks - header name `X-Webhook-Token` (any name works) and a long random value.
   - **Header Auth** for the AI - header name `x-api-key`, value = your API key.

   *Check:* three credentials are listed.
3. **Invite the Slack app** to the support channel (and the escalation channel, if you use one). *Check:* the app is listed as a member.
4. **Import** `workflow/customer_message_triage.workflow.json`. *Check:* the canvas shows six coloured lanes and a "START HERE" note.
5. **Re-connect the table.** Open each of the **six Data Table nodes** and select `Customer_Message_Triage_Log` again (the import keeps only a placeholder).
   *Check:* none of the six nodes shows a warning.
6. **Attach credentials.** Webhook credential on both Webhook nodes; AI credential on `LLM - Analyse Customer Message`; Slack credential on both Slack nodes.
   *Check:* no node shows a missing-credential warning.
7. **Edit the settings.** In `Config - Edit Me` set `supportChannelId` (e.g. `C0123ABCD`), optionally `escalationChannelId`, and `llmModel`.
   Put the same support channel id in `Slack - Execution Failure Alert` (replace `C0REPLACEME`).
   *Check:* no placeholder remains. Slack channel ids contain **letters and digits only** - n8n refuses to publish otherwise.
8. **Enable crash alerts.** Workflow settings -> **Error workflow** -> choose this workflow. *Check:* the setting shows the workflow's name.
9. **Test, then publish.** With the workflow open, send an example request to the **test** address (`/webhook-test/...`, after "Listen for test event"), check the log row and the Slack message, then **publish**.
   Production addresses exist only after publishing.
   *Check:* answer `200` with `"status":"awaiting_approval"`, a Slack message appeared, one new log row exists.
10. **Send the six sample messages** with [`examples/send-samples.sh`](../examples/send-samples.sh) and read the results with the team.
    *Check:* categories, urgency and tone are sensible for each.

```bash
export N8N_BASE_URL=https://your-n8n.example.com
export N8N_WEBHOOK_TOKEN=<your webhook token>
./examples/send-samples.sh
```

## First-day verification checklist

- [ ] Send the six sample messages with live credentials - sensible category, urgency and tone for each.
- [ ] Check each Slack message: layout, escalation banner on the complaint, no stray mentions.
- [ ] Send a message with a missing id - `400`, row `failed`, Slack alert.
- [ ] Temporarily use a wrong AI key - `needs_human` with an "authentication" reason.
- [ ] Record an approval for one message - the row shows reviewer and time.
- [ ] Set an escalation channel and resend the complaint - it appears in the escalation channel.
- [ ] Make a copy of the workflow fail on purpose - the crash alert appears in Slack.

## Using another AI provider

Provider-specific code lives in three places only: `Build LLM Request` (request shape), the HTTP node `LLM - Analyse Customer Message`
(URL and auth), and `Validate AI Output` (reading the reply). Edit the sources in `src/code-nodes/`, run `npm run sync` and `npm test`.

## Updating the workflow

Edit the readable Code-node sources under `src/code-nodes/`, run `npm run sync` to copy them into the workflow file, run `npm test`,
then re-import. See [CONTRIBUTING.md](../CONTRIBUTING.md).
