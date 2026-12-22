'use strict';
/** Installs, starts and talks to a local n8n instance (used only by the end-to-end tests). */
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const cfg = require('./config');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function binPath() { return path.join(cfg.DIR, 'node_modules', '.bin', 'n8n'); }

/** npm-installs the pinned n8n into cfg.DIR (about 2,300 packages; several minutes the first time). */
function ensureInstalled(log = console.log) {
  if (fs.existsSync(binPath())) { log(`n8n already installed in ${cfg.DIR}`); return; }
  log(`Installing n8n@${cfg.N8N_VERSION} into ${cfg.DIR} (first run only, this takes a few minutes)...`);
  fs.mkdirSync(cfg.DIR, { recursive: true });
  const pkg = path.join(cfg.DIR, 'package.json');
  if (!fs.existsSync(pkg)) fs.writeFileSync(pkg, JSON.stringify({ name: 'e2e-n8n', private: true }));
  const r = spawnSync('npm', ['install', `n8n@${cfg.N8N_VERSION}`, '--no-audit', '--no-fund', '--loglevel=error'], { cwd: cfg.DIR, stdio: 'inherit' });
  if (r.status !== 0 || !fs.existsSync(binPath())) throw new Error('npm install of n8n failed');
}

/** Starts n8n with a fresh data folder and resolves once /healthz answers. */
async function start(log = console.log) {
  const base0 = `http://127.0.0.1:${cfg.PORT}`;
  const inUse = await fetch(`${base0}/healthz`, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false);
  if (inUse) throw new Error(`Port ${cfg.PORT} is already in use (another n8n?). Stop it, or set E2E_PORT to a free port - the tests must not run against an unknown server.`);
  const dataDir = path.join(cfg.DIR, 'data');
  fs.rmSync(dataDir, { recursive: true, force: true });
  const logFile = fs.openSync(path.join(cfg.DIR, 'n8n.log'), 'w');
  const child = spawn(binPath(), ['start'], {
    cwd: cfg.DIR,
    stdio: ['ignore', logFile, logFile],
    env: {
      ...process.env,
      N8N_USER_FOLDER: dataDir,
      N8N_PORT: String(cfg.PORT),
      N8N_HOST: '127.0.0.1',
      N8N_LISTEN_ADDRESS: '0.0.0.0',
      N8N_WORKER_SERVER_ADDRESS: '0.0.0.0',
      N8N_RUNNERS_BROKER_LISTEN_ADDRESS: '127.0.0.1',
      N8N_RUNNERS_ENABLED: 'false',
      N8N_SECURE_COOKIE: 'false',
      N8N_DIAGNOSTICS_ENABLED: 'false',
      N8N_VERSION_NOTIFICATIONS_ENABLED: 'false',
      N8N_PERSONALIZATION_ENABLED: 'false',
      N8N_BLOCK_ENV_ACCESS_IN_NODE: 'false',
    },
  });
  let exited = false;
  child.on('exit', () => { exited = true; });
  const base = `http://127.0.0.1:${cfg.PORT}`;
  for (let i = 0; i < 120; i++) {
    if (exited) throw new Error(`n8n exited during start-up; see ${path.join(cfg.DIR, 'n8n.log')}`);
    try {
      // /healthz answers while database migrations are still running; wait until the REST API itself is usable
      const health = await fetch(`${base}/healthz`);
      const settings = health.ok ? await fetch(`${base}/rest/settings`) : null;
      if (settings && settings.ok && (await settings.json()).data) { log(`n8n is up and ready (${base})`); return { child, base }; }
    } catch { /* not yet */ }
    await sleep(2000);
  }
  child.kill('SIGKILL');
  throw new Error(`n8n did not become healthy; see ${path.join(cfg.DIR, 'n8n.log')}`);
}

async function stop(instance) {
  if (!instance || !instance.child || instance.child.exitCode !== null) return;
  instance.child.kill('SIGTERM');
  for (let i = 0; i < 20 && instance.child.exitCode === null; i++) await sleep(250);
  if (instance.child.exitCode === null) instance.child.kill('SIGKILL');
}

/** Minimal client for the n8n REST endpoints the tests need. */
class Api {
  constructor(base) { this.base = base; this.cookie = ''; this.projectId = ''; }

  async raw(method, p, body) {
    const res = await fetch(this.base + p, { method, headers: { 'Content-Type': 'application/json', ...(this.cookie ? { cookie: this.cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { res, json };
  }

  async call(method, p, body) {
    const { res, json } = await this.raw(method, p, body);
    if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${String(typeof json === 'string' ? json : JSON.stringify(json)).slice(0, 500)}`);
    return json && json.data !== undefined ? json.data : json;
  }

  async signIn() {
    await this.raw('POST', '/rest/owner/setup', cfg.OWNER);   // ignore "already set up"
    const { res, json } = await this.raw('POST', '/rest/login', { emailOrLdapLoginId: cfg.OWNER.email, password: cfg.OWNER.password });
    if (!res.ok) throw new Error(`login failed: ${JSON.stringify(json).slice(0, 300)}`);
    const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    const auth = cookies.map((c) => c.split(';')[0]).find((c) => c.startsWith('n8n-auth='));
    if (!auth) throw new Error('login did not return an n8n-auth cookie');
    this.cookie = auth;
    this.projectId = (await this.call('GET', '/rest/projects/personal')).id;
  }

  createTable(name, columns) { return this.call('POST', `/rest/projects/${this.projectId}/data-tables`, { name, columns: columns.map((c) => ({ name: c, type: 'string' })) }); }
  deleteTable(id) { return this.call('DELETE', `/rest/projects/${this.projectId}/data-tables/${id}`); }
  async rows(tableId) {
    const d = await this.call('GET', `/rest/projects/${this.projectId}/data-tables/${tableId}/rows?take=500`);
    return Array.isArray(d) ? d : (d.data || []);
  }
  createHeaderAuth(name, header, value) { return this.call('POST', '/rest/credentials', { name, type: 'httpHeaderAuth', data: { name: header, value }, projectId: this.projectId }); }
  createSlackCredential(name) { return this.call('POST', '/rest/credentials', { name, type: 'slackApi', data: { accessToken: 'e2e-fake-token-not-a-real-slack-token' }, projectId: this.projectId }); }
  importWorkflow(wf) { return this.call('POST', '/rest/workflows', { ...wf, projectId: this.projectId }); }
  getWorkflow(id) { return this.call('GET', `/rest/workflows/${id}`); }
  activate(id, versionId) { return this.call('POST', `/rest/workflows/${id}/activate`, { versionId }); }
  deactivate(id) { return this.call('POST', `/rest/workflows/${id}/deactivate`, {}); }
  patchWorkflow(id, body) { return this.call('PATCH', `/rest/workflows/${id}`, body); }
  async removeWorkflow(id) {
    await this.deactivate(id).catch(() => {});
    await this.call('POST', `/rest/workflows/${id}/archive`, {}).catch(() => {});
    await this.call('DELETE', `/rest/workflows/${id}`).catch(() => {});
  }
}

module.exports = { ensureInstalled, start, stop, Api, sleep, binPath };
