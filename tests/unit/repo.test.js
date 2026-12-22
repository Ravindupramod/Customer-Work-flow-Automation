'use strict';
/** Repository consistency: schema, examples, scripts, required files and documentation stay in step with the workflow. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));
const wf = JSON.parse(read('workflow/customer_message_triage.workflow.json'));
const schema = JSON.parse(read('data-table/Customer_Message_Triage_Log.schema.json'));
const schemaCols = schema.columns.map((c) => c.name);

test('the schema lists the 16 documented columns', () => assert.equal(schemaCols.length, 16));
test('every column written by a Data Table node exists in the schema', () => {
  for (const n of wf.nodes.filter((x) => x.type.endsWith('dataTable') && x.parameters.columns)) {
    for (const col of Object.keys(n.parameters.columns.value)) assert.ok(schemaCols.includes(col), `${n.name} writes unknown column ${col}`);
  }
});
test('"Save Result" writes all 14 log columns of the original brief', () => {
  const cols = Object.keys(wf.nodes.find((n) => n.name === 'Data Table - Save Result').parameters.columns.value);
  assert.equal(cols.length, 14);
  assert.deepEqual(cols, schemaCols.slice(0, 14));
});
test('the review node writes status, reviewer and time only (plus the key)', () => {
  const cols = Object.keys(wf.nodes.find((n) => n.name === 'Data Table - Save Review Decision').parameters.columns.value).sort();
  assert.deepEqual(cols, ['message_id', 'reviewed_at', 'reviewed_by', 'status']);
});
test('the seven documented statuses are all defined in the schema', () => {
  assert.deepEqual(Object.keys(schema.statuses).sort(), ['approved', 'awaiting_approval', 'failed', 'needs_human', 'needs_revision', 'received', 'rejected']);
});
test('each status is actually produced somewhere in the code or workflow', () => {
  const haystack = fs.readdirSync(path.join(root, 'src/code-nodes')).filter((f) => f.endsWith('.js')).map((f) => read(`src/code-nodes/${f}`)).join('\n') + JSON.stringify(wf);
  for (const s of Object.keys(schema.statuses)) assert.ok(haystack.includes(`'${s}'`) || haystack.includes(`"${s}"`) || haystack.includes(`= ${s}`) || haystack.includes(s), s);
});

test('example requests are valid JSON; the six samples carry message_id MSG-1001..1006 and a message', () => {
  const files = fs.readdirSync(path.join(root, 'examples/requests')).filter((f) => /^0\d-.*\.json$/.test(f)).sort();
  assert.equal(files.length, 6);
  files.forEach((f, i) => {
    const b = JSON.parse(read(`examples/requests/${f}`));
    assert.equal(b.message_id, `MSG-100${i + 1}`);
    assert.ok(typeof b.message === 'string' && b.message.length > 10);
  });
});
test('the invalid examples really are invalid, and the review example is a valid decision', () => {
  const { norm } = require('./harness');
  for (const f of ['invalid-missing-id', 'invalid-empty-message', 'invalid-wrong-types']) {
    assert.equal(norm(JSON.parse(read(`examples/requests/${f}.json`))).valid, false, f);
  }
  const rv = JSON.parse(read('examples/requests/review-approve.json'));
  assert.ok(['approved', 'rejected', 'needs_revision'].includes(rv.decision) && rv.reviewer && rv.message_id);
});
test('the six sample messages are valid input', () => {
  const { norm } = require('./harness');
  for (const f of fs.readdirSync(path.join(root, 'examples/requests')).filter((x) => /^0\d-/.test(x))) assert.equal(norm(JSON.parse(read(`examples/requests/${f}`))).valid, true, f);
});

test('package.json scripts point at files that exist', () => {
  const pkg = JSON.parse(read('package.json'));
  for (const cmd of Object.values(pkg.scripts)) {
    for (const m of cmd.matchAll(/(?:node|bash)\s+"?([\w./-]+\.(?:js|sh))/g)) assert.ok(exists(m[1]), `${cmd} -> ${m[1]}`);
  }
  assert.match(pkg.engines.node, />=22/);
  assert.equal(Object.keys(pkg.dependencies || {}).length, 0, 'the project has no runtime dependencies');
});
test('the manifest maps every Code-node source file', () => {
  const m = JSON.parse(read('src/code-nodes/manifest.json'));
  const files = fs.readdirSync(path.join(root, 'src/code-nodes')).filter((f) => f.endsWith('.js')).sort();
  assert.deepEqual(Object.keys(m.nodes).sort(), files);
});

test('required repository files exist', () => {
  for (const f of ['README.md', 'LICENSE', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', '.gitignore', '.editorconfig', '.gitattributes',
    'docs/SETUP.md', 'docs/OPERATIONS.md', 'docs/ARCHITECTURE.md', 'docs/API.md', 'docs/TESTING.md',
    'docs/Customer_Message_Triage_Documentation.tex', 'docs/Customer_Message_Triage_Documentation.pdf',
    '.github/workflows/ci.yml', '.github/pull_request_template.md', 'scripts/build-docs.sh', 'examples/send-samples.sh',
    '.env.example', 'CODE_OF_CONDUCT.md', 'workflow/README.md', 'tests/e2e/README.md', 'examples/requests/README.md']) assert.ok(exists(f), f);
});
test('.gitignore keeps node_modules, local n8n installs, env files and LaTeX build files out', () => {
  const g = read('.gitignore');
  for (const p of ['node_modules/', '.e2e/', '.env', '*.aux']) assert.ok(g.includes(p), p);
});
test('the PDF is a real PDF', () => assert.equal(fs.readFileSync(path.join(root, 'docs/Customer_Message_Triage_Documentation.pdf')).subarray(0, 5).toString(), '%PDF-'));
test('no file in the repository contains a secret-looking string', () => {
  const skip = new Set(['node_modules', '.e2e', '.git']);
  const hits = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (!/\.(pdf|png)$/.test(e.name) && e.name !== 'validator.test.js' && e.name !== 'validate-workflow.js') {
        if (/(sk-ant-[A-Za-z0-9_-]{10,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{12,}|-----BEGIN (RSA |EC )?PRIVATE KEY)/.test(fs.readFileSync(p, 'utf8'))) hits.push(path.relative(root, p));
      }
    }
  })(root);
  assert.deepEqual(hits, []);
});
test('workflow, docs and code use the same webhook paths', () => {
  const doc = read('docs/API.md');
  for (const p of ['/webhook/customer-message-triage', '/webhook/customer-message-review']) assert.ok(doc.includes(p), p);
});
