# Example requests

| File | Purpose | Expected answer (with a working AI + Slack) |
|---|---|---|
| `01`-`06` | The six sample messages from the brief | `200`, status `awaiting_approval` (the complaint is `escalated: true`) |
| `invalid-missing-id.json` | No `message_id` | `400`, status `failed`, logged as `INVALID-<run>` |
| `invalid-empty-message.json` | Message is only spaces | `400`, status `failed` |
| `invalid-wrong-types.json` | Wrong data types | `400`, status `failed` |
| `review-approve.json` | Record a decision for `MSG-1005` (send **after** that message was triaged) | `200`, status `approved` |

Send them with `../send-samples.sh` (see the header of that script for the environment variables).
Sending a file twice returns `status: "duplicate"` the second time - that is the duplicate protection working.
