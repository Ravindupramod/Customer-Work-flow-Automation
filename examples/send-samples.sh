#!/usr/bin/env bash
# Sends the example requests to a running workflow and prints the answers.
#
#   export N8N_BASE_URL=https://your-n8n.example.com
#   export N8N_WEBHOOK_TOKEN=...                      # the value of your webhook Header Auth credential
#   ./examples/send-samples.sh                        # the six sample messages + three invalid examples
#   ./examples/send-samples.sh examples/requests/review-approve.json   # record a decision (message must exist)
#
# Optional: N8N_WEBHOOK_HEADER (default X-Webhook-Token), N8N_WEBHOOK_PREFIX (default "webhook";
# use "webhook-test" while the workflow is open in the editor and "Listen for test event" is active).
set -euo pipefail

base="${N8N_BASE_URL:?Set N8N_BASE_URL, e.g. https://your-n8n.example.com}"
token="${N8N_WEBHOOK_TOKEN:?Set N8N_WEBHOOK_TOKEN}"
header="${N8N_WEBHOOK_HEADER:-X-Webhook-Token}"
prefix="${N8N_WEBHOOK_PREFIX:-webhook}"
here="$(cd "$(dirname "$0")" && pwd)"

files=("$@")
if [ "${#files[@]}" -eq 0 ]; then
  files=("$here"/requests/0*.json "$here"/requests/invalid-*.json)
fi

for f in "${files[@]}"; do
  case "$(basename "$f")" in
    review-*) path="customer-message-review" ;;
    *)        path="customer-message-triage" ;;
  esac
  printf '\n== %s -> /%s/%s\n' "$(basename "$f")" "$prefix" "$path"
  curl -sS -m 200 -w '\nHTTP %{http_code}\n' -X POST "$base/$prefix/$path" \
    -H 'Content-Type: application/json' -H "$header: $token" --data-binary @"$f"
done
