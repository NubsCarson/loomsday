#!/usr/bin/env node
// Spawn Loomsday Directory (:4180) and all 11 standalone apps (:4181-4189, :4191-4192; 4190 is WHATWG Fetch/Chromium-blocked ManageSieve) and forward shutdown signals cleanly.

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_LIST, APP_PORTS } from '../packages/core/tools.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HOST = process.env.HOST || '127.0.0.1';

const children = new Map();
let shuttingDown = false;

const DIRECTORY_ENTRY = {
  id: 'loomsday',
  name: 'Loomsday',
  port: 4180,
};

const ALL_APPS = [
  DIRECTORY_ENTRY,
  ...TOOL_LIST.map((tool) => ({
    id: tool.id,
    name: tool.name,
    port: APP_PORTS[tool.id],
  })),
];

function printTable() {
  const header = `${'APP'.padEnd(13)} ${'NAME'.padEnd(13)} ${'URL'.padEnd(26)} SKILL`;
  console.log('');
  console.log(`Monorepo Dev Launcher (Directory + ${TOOL_LIST.length} Standalone Apps)`);
  console.log('='.repeat(header.length + 14));
  console.log(header);
  console.log('-'.repeat(header.length + 14));
  for (const app of ALL_APPS) {
    const baseUrl = `http://${HOST}:${app.port}`;
    console.log(
      `${app.id.padEnd(13)} ${app.name.padEnd(13)} ${baseUrl.padEnd(26)} ${baseUrl}/SKILL.md`,
    );
  }
  console.log('');
  console.log(`Press Ctrl+C to stop all ${ALL_APPS.length} servers.`);
}

function stopAll(signal = 'SIGTERM') {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[dev:all] Stopping all ${children.size} servers (${signal})...`);

  for (const [slug, child] of children.entries()) {
    if (!child.killed && child.exitCode === null) {
      try {
        child.kill('SIGTERM');
      } catch {
        try {
          child.kill();
        } catch {
          // already exited
        }
      }
    }
    children.delete(slug);
  }

  const timer = setTimeout(() => {
    process.exit(0);
  }, 1500);
  timer.unref();
}

for (const app of ALL_APPS) {
  const slug = app.id;
  const port = app.port;
  const entry = path.join(ROOT, 'apps', slug, 'server.mjs');

  const child = spawn(process.execPath, [entry], {
    cwd: path.join(ROOT, 'apps', slug),
    env: {
      ...process.env,
      HOST,
      PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout.on('data', (chunk) => {
    const text = chunk.toString('utf8').trimEnd();
    if (text) console.log(text);
  });

  child.stderr.on('data', (chunk) => {
    const text = chunk.toString('utf8').trimEnd();
    if (text) console.error(`[${slug}] ${text}`);
  });

  child.on('exit', (code, sig) => {
    children.delete(slug);
    if (!shuttingDown && code !== 0) {
      console.error(`[dev:all] ${slug} exited unexpectedly (code=${code}, signal=${sig || 'none'})`);
    }
    if (shuttingDown && children.size === 0) {
      process.exit(0);
    }
  });

  children.set(slug, child);
}

printTable();

process.on('SIGINT', () => stopAll('SIGINT'));
process.on('SIGTERM', () => stopAll('SIGTERM'));
