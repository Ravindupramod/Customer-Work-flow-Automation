#!/usr/bin/env node
'use strict';
/**
 * Keeps the readable Code-node sources (src/code-nodes/*.js) and the copies embedded in the
 * n8n workflow JSON identical.
 *
 *   node scripts/sync-code-nodes.js --check   exit 1 if any node differs (used by `npm test` and CI)
 *   node scripts/sync-code-nodes.js --write   copy the source files into the workflow JSON
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/code-nodes/manifest.json'), 'utf8'));
const wfPath = path.join(root, manifest.workflow);
const mode = process.argv.includes('--write') ? 'write' : 'check';

const raw = fs.readFileSync(wfPath, 'utf8');
const wf = JSON.parse(raw);
let differences = 0;
let written = 0;

for (const [file, nodeName] of Object.entries(manifest.nodes)) {
  const node = wf.nodes.find((n) => n.name === nodeName);
  if (!node) { console.error(`MISSING  node "${nodeName}" not found in workflow`); differences++; continue; }
  const src = fs.readFileSync(path.join(root, 'src/code-nodes', file), 'utf8');
  if (node.parameters.jsCode === src) { console.log(`in sync  ${file}  <->  ${nodeName}`); continue; }
  if (mode === 'write') { node.parameters.jsCode = src; written++; console.log(`updated  ${file}  ->  ${nodeName}`); }
  else { console.error(`DIFFERS  ${file}  <->  ${nodeName}`); differences++; }
}

const codeNodes = wf.nodes.filter((n) => n.type === 'n8n-nodes-base.code').map((n) => n.name);
const unlisted = codeNodes.filter((n) => !Object.values(manifest.nodes).includes(n));
if (unlisted.length) { console.error(`UNLISTED Code nodes (add them to manifest.json): ${unlisted.join(', ')}`); differences++; }

if (mode === 'write') {
  if (written) fs.writeFileSync(wfPath, JSON.stringify(wf, null, 2) + '\n');
  console.log(`\n${written} node(s) updated.`);
  process.exit(differences ? 1 : 0);
}
console.log(differences ? `\n${differences} problem(s). Run "npm run sync" after editing src/code-nodes.` : '\nAll Code nodes are in sync.');
process.exit(differences ? 1 : 0);
