'use strict';
const path = require('path');

module.exports = {
  /** n8n version the workflow is tested against (override with E2E_N8N_VERSION). */
  N8N_VERSION: process.env.E2E_N8N_VERSION || '2.35.7',
  /** Where n8n is installed and where its data lives. Never committed (see .gitignore). */
  DIR: path.resolve(process.env.E2E_DIR || path.join(__dirname, '../../../.e2e')),
  PORT: Number(process.env.E2E_PORT || 5678),
  MOCK_PORT: Number(process.env.E2E_MOCK_PORT || 9000),
  TOKEN: 'e2e-webhook-token',
  LLM_KEY: 'e2e-llm-key',
  OWNER: { email: 'e2e@example.com', firstName: 'E2E', lastName: 'Tester', password: 'E2eTest123!' },
  CHANNELS: { support: 'C0SUPPORT', escalation: 'C0ESCALATE' },
  TABLE_NAME: 'Customer_Message_Triage_Log',
  TABLE_COLUMNS: ['timestamp', 'message_id', 'channel', 'customer_name', 'customer_email', 'order_number', 'category', 'urgency',
    'sentiment', 'summary', 'draft_reply', 'original_message', 'status', 'error_details', 'reviewed_by', 'reviewed_at'],
  /** The LLM call timeout is shortened in the test copy so the time-out scenario finishes quickly. */
  TEST_LLM_TIMEOUT_MS: 3000,
};
