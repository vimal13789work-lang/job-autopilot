#!/usr/bin/env node
'use strict';
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Store } = require('./store');
const { Engine } = require('./engine');
const { PORTALS } = require('./portals');
const { withBrowser, openForLogin, closeBrowser } = require('./browser');
const { createApp } = require('./server');
const { HOST, PORT, PATHS, TICK_MS, DATA_DIR } = require('./config');

const store = new Store();
const engine = new Engine(store, {
  portals: PORTALS,
  withBrowser,
  cvPath: () => (store.profile?.cvFile ? path.join(PATHS.uploads, path.basename(store.profile.cvFile)) : null),
});
const { app, token } = createApp({ store, engine, portals: PORTALS, openForLogin: (u) => openForLogin(u, {}), port: PORT });

const server = app.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}/?token=${token}`;
  console.log('\n  Job Autopilot is running.');
  console.log(`  Open this link in your browser (do not share it):\n\n  ${url}\n`);
  console.log(`  Data folder: ${DATA_DIR}\n`);
  if (!process.env.NO_OPEN) {
    const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    try { spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref(); } catch { /* the link is printed above */ }
  }
  engine.start(TICK_MS);
});

async function shutdown() {
  engine.stop();
  server.close();
  await closeBrowser();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
