import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { test, after } from 'node:test';
import { loadCheckpoint, saveCheckpoint } from '../src/agents/helpers/checkpoint.js';
import { logEvent, getLogPath } from '../src/agents/helpers/logger.js';
import scoutAndTriage from '../src/agents/scoutAndTriage.js';
import fixerAndReporter from '../src/agents/fixerAndReporter.js';
import { main } from '../src/index.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nightshift-test-'));
const tempStateFile = path.join(tmpDir, 'checkpoint.json');
const tempLogFile = path.join(tmpDir, 'night-shift.log');
const tempReportFile = path.join(tmpDir, 'morning-report.md');

const origEnv = { ...process.env };
const origFetch = global.fetch;

after(() => {
  process.env = origEnv;
  global.fetch = origFetch;
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('checkpoint saves, loads, and recovers in_progress items after crash', () => {
  process.env.STATE_FILE = tempStateFile;
  fs.rmSync(tempStateFile, { force: true });

  // Missing file returns default state
  assert.deepStrictEqual(loadCheckpoint(), { queue: [], processed: {}, in_progress: null });

  // Save and load normal state
  saveCheckpoint({
    queue: [{ key: 'q2', status: 'pending' }],
    processed: {},
    in_progress: { key: 'q1', status: 'in_progress' }
  });
  const recovered = loadCheckpoint();
  assert.strictEqual(recovered.in_progress, null);
  assert.strictEqual(recovered.queue[0].key, 'q1');
  assert.strictEqual(recovered.queue[0].status, 'pending');
  assert.strictEqual(recovered.queue[0].notes, 'Recovered from crash');

  // Corrupt JSON falls back safely
  fs.writeFileSync(tempStateFile, '{bad-json');
  assert.deepStrictEqual(loadCheckpoint(), { queue: [], processed: {}, in_progress: null });
});

test('logger writes timestamped log events to RUN_LOG_FILE', () => {
  process.env.RUN_LOG_FILE = tempLogFile;
  logEvent('Test message');
  const content = fs.readFileSync(getLogPath(), 'utf8');
  assert.ok(content.includes('Test message'));
});

test('scoutAndTriage skips when SONAR_TOKEN is missing', async () => {
  process.env.RUN_LOG_FILE = tempLogFile;
  delete process.env.SONAR_TOKEN;
  await scoutAndTriage();
  const content = fs.readFileSync(tempLogFile, 'utf8');
  assert.ok(content.includes('SONAR_TOKEN not set'));
});

test('scoutAndTriage fetches, deduplicates, triages, and handles Quality Gate error', async () => {
  process.env.STATE_FILE = tempStateFile;
  process.env.RUN_LOG_FILE = tempLogFile;
  process.env.SONAR_TOKEN = 'test-token';
  process.env.SONAR_HOST_URL = 'https://sonarcloud.io';
  process.env.SONAR_PROJECT_KEY = 'test-proj';

  saveCheckpoint({
    queue: [],
    processed: { existing: { triagedAt: '2026-01-01T00:00:00.000Z', auto_fix: true } },
    in_progress: null
  });

  global.fetch = async (url) => {
    if (url.includes('/api/issues/search')) {
      return {
        ok: true,
        json: async () => ({
          issues: [
            { key: 'existing', rule: 'r0', component: 'c0', message: 'old', severity: 'MINOR', type: 'CODE_SMELL' },
            { key: 'i1', rule: 'r1', component: 'c1', message: 'minor smell', severity: 'MINOR', type: 'CODE_SMELL' },
            { key: 'i2', rule: 'r2', component: 'c2', message: 'critical bug', severity: 'CRITICAL', type: 'BUG' }
          ]
        })
      };
    }
    if (url.includes('/api/qualitygates/project_status')) {
      return { ok: false, statusText: 'Test Gate Error' };
    }
    throw new Error('Unexpected URL');
  };

  await scoutAndTriage();
  const after = loadCheckpoint();
  assert.strictEqual(after.queue.length, 2);
  assert.strictEqual(after.processed.i1.auto_fix, true);
  assert.strictEqual(after.processed.i2.auto_fix, false);
});

test('fixerAndReporter processes auto-fixable item and writes morning report', async () => {
  process.env.STATE_FILE = tempStateFile;
  process.env.RUN_LOG_FILE = tempLogFile;
  process.env.MORNING_REPORT_FILE = tempReportFile;

  saveCheckpoint({
    cycleCount: 5,
    queue: [
      { key: 'test1', auto_fix: true, status: 'pending', rule: 'A', component: '', message: 'fix me', severity: 'MINOR', type: 'BUG', notes: 'auto-fixable' },
      { key: 'test2', auto_fix: false, status: 'pending', rule: 'B', component: '', message: 'manual', severity: 'CRITICAL', type: 'CODE_SMELL', notes: 'needs-human' }
    ],
    processed: {},
    in_progress: null
  });

  await fixerAndReporter();
  const updated = loadCheckpoint();
  assert.strictEqual(updated.processed.test1.status, 'fixed');
  assert.strictEqual(updated.queue.length, 1);
  assert.strictEqual(updated.queue[0].key, 'test2');

  const report = fs.readFileSync(tempReportFile, 'utf8');
  assert.ok(report.includes('# Morning Report'));
  assert.ok(report.includes('test1: fixed'));
  assert.ok(report.includes('test2: B — manual'));
});

test('main runs a configured single cycle cleanly when target hours is 0', async () => {
  process.env.STATE_FILE = tempStateFile;
  process.env.RUN_LOG_FILE = tempLogFile;
  process.env.MORNING_REPORT_FILE = tempReportFile;
  process.env.SHIFT_TARGET_HOURS = '1';
  process.env.SHIFT_INTERVAL_MS = '3600000';
  delete process.env.SONAR_TOKEN;

  saveCheckpoint({ cycleCount: 0, queue: [], processed: {}, in_progress: null });
  await main();
  const after = loadCheckpoint();
  assert.strictEqual(after.cycleCount, 1);
});
