'use strict';
/**
 * Runs an n8n Code-node script outside n8n, with stand-ins for the helpers n8n provides:
 *   $input, $json, $('Node Name'), $execution, $runIndex
 * `named` maps node names to the JSON that node "produced" earlier in the run.
 */
const fs = require('fs');
const path = require('path');

const CODE_DIR = path.resolve(__dirname, '../../src/code-nodes');
const source = (file) => fs.readFileSync(path.join(CODE_DIR, file), 'utf8');

function run(file, { input = {}, json, named = {}, runIndex = 0, executionId = 4242 } = {}) {
  const $ = (name) => {
    const v = named[name];
    return { first: () => ({ json: v }), all: () => [{ json: v }], isExecuted: v !== undefined };
  };
  const items = Array.isArray(input) ? input : [input];
  const $input = { first: () => ({ json: items[0] }), all: () => items.map((j) => ({ json: j })) };
  const fn = new Function('$input', '$json', '$', '$execution', '$runIndex', source(file));
  return fn($input, json ?? items[0], $, { id: executionId }, runIndex)[0].json;
}

/** Convenience: run the normaliser on a request body. */
const norm = (body) => run('01_normalize.js', { input: { body } });

module.exports = { run, norm, source, CODE_DIR };
