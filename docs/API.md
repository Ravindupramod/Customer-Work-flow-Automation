# Web Interface Reference

> **Authentication:** Both endpoints require the **Header Auth** credential configured in n8n (default header: `X-Webhook-Token`).
> - **Production URLs:** `/webhook/...` (active after publishing)
> - **Test URLs:** `/webhook-test/...` (active while listening in the n8n editor)

---

## `POST /webhook/customer-message-triage`

### Request

```json
{
  "message_id": "MSG-1001",
  "channel": "email",
  "customer_name": "Sarah",
  "customer_email": "sarah@example.com",
  "order_number": "PL-48213",
  "message": "Hi, my mattress was meant to arrive on Monday and it's now Thursday. No one has called me. Where is it?"
}
```

| Field | Required | Rule |
|---|---|---|
| `message_id` | yes | Text, or a number (converted to text); trimmed; not empty; max 200 characters |
| `message` | yes | Text only; trimmed; not empty or only spaces; max 5 000 characters (longer is rejected) |
| `channel`, `customer_name`, `customer_email`, `order_number` | no | Text or number; trimmed; cut to 200 characters; a wrong type is ignored with a warning; e-mail format not checked |

### Answers

| Situation | HTTP | `success` | `status` |
|---|---|---|---|
| Draft created, team notified | 200 | `true` | `awaiting_approval` |
| Duplicate `message_id` | 200 | `true` | `duplicate` |
| AI step failed / output invalid / Slack failed | 202 | `false` | `needs_human` |
| Invalid input | 400 | `false` | `failed` |
| Wrong or missing token | 403 | - | produced by n8n |
| Broken JSON sent with a JSON content type | 422 | - | produced by n8n (never reaches the workflow) |

```json
{ "success": true, "status": "awaiting_approval", "message_id": "MSG-1005", "log_reference": "MSG-1005",
  "category": "complaint", "urgency": "high", "escalated": true,
  "logged": true, "notification": "sent", "errors": [] }
```

Fields: `success`, `status`, `message_id` (the supplied id, or `null`), `log_reference` (row key; `INVALID-<run>` for invalid input), `category`, `urgency`,
`escalated`, `logged`, `notification` (`sent` / `failed` / `skipped`), `errors`. **The draft reply is never included.**

The caller waits for the whole run. With all retries used, a request can take about 155 s (4 x 30 s time-outs + 35 s of waiting): allow roughly three minutes.

## `POST /webhook/customer-message-review`

```json
{ "message_id": "MSG-1005", "decision": "approved", "reviewer": "Priya" }
```

`decision`: `approved` | `rejected` | `needs_revision`. `reviewer` is required (max 100 characters).

| HTTP | When |
|---|---|
| 200 | Recorded. Body: `success`, `message_id`, `status`, `reviewed_by`, `reviewed_at`, and the note *"Internal status only. No reply has been sent to the customer."* |
| 400 | Invalid body, decision or reviewer |
| 403 | Missing or wrong token |
| 404 | No log row for that `message_id` |
| 409 | Current status does not allow a decision (only `awaiting_approval` and `needs_revision` do); body includes `current_status` |
| 500 | The row could not be updated |

## The AI contract

The AI must answer through the tool `record_triage` with exactly five fields; `category` in `delivery`, `trial_or_return`, `warranty`, `product_question`, `complaint`, `other`;
`urgency` in `low`, `medium`, `high`; `sentiment` in `positive`, `neutral`, `negative`; `summary` and `draft_reply` non-empty text.
The full instructions and schema are in [`src/code-nodes/03_build_llm_request.js`](../src/code-nodes/03_build_llm_request.js) and in the PDF documentation.
