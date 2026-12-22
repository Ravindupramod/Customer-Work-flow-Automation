'use strict';
/** Tiny recorder used by every end-to-end suite. */
const cfg = require('./config');

function recorder(suite) {
  const checks = [];
  const t = (name, ok, detail = '') => {
    const pass = !!ok;
    checks.push({ suite, name, pass, detail: pass ? '' : String(detail).slice(0, 400) });
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass || !detail ? '' : `\n        ${String(detail).slice(0, 400)}`}`);
  };
  return { t, checks };
}

/** Request helpers bound to one deployed workflow. */
function client(base, mock) {
  const url = { triage: `${base}/webhook/customer-message-triage`, review: `${base}/webhook/customer-message-review`, crash: `${base}/webhook/crash-test` };
  const headers = { 'Content-Type': 'application/json', 'X-Webhook-Token': cfg.TOKEN };
  const send = async (target, body, { headers: h = headers, raw = false } = {}) => {
    const t0 = Date.now();
    const res = await fetch(target, { method: 'POST', headers: h, body: raw ? body : JSON.stringify(body) });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { http: res.status, body: json, secs: (Date.now() - t0) / 1000 };
  };
  return {
    url, headers, mock,
    triage: (body, opts) => send(url.triage, body, opts),
    review: (body, opts) => send(url.review, body, opts),
    sendRaw: send,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, { timeoutMs = 20000, everyMs = 500 } = {}) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(everyMs); }
  return null;
}

module.exports = { recorder, client, sleep, waitFor };
