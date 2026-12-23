import 'dotenv/config';
import scoutAndTriage from './agents/scoutAndTriage.js';
import fixerAndReporter from './agents/fixerAndReporter.js';
import { logEvent } from './agents/helpers/logger.js';

import process from 'process';
import { pathToFileURL } from 'url';
import { loadCheckpoint, saveCheckpoint } from './agents/helpers/checkpoint.js';

export async function main() {
  const shiftHours = Number.parseInt(process.env.SHIFT_TARGET_HOURS ?? 6, 10);
  const intervalMs = Number.parseInt(process.env.SHIFT_INTERVAL_MS ?? 60000, 10);
  const cycles = Math.ceil((shiftHours * 60 * 60 * 1000) / intervalMs);
  const control = { stop: false };

  // Load cycleCount from checkpoint file
  let state = loadCheckpoint();
  if (typeof state.cycleCount !== 'number') state.cycleCount = 0;
  let { cycleCount } = state;

  let sleepTimer = null;
  let sleepResolve = null;

  function cancelSleep() {
    if (sleepTimer) {
      clearTimeout(sleepTimer);
      sleepTimer = null;
    }
    if (sleepResolve) {
      sleepResolve();
      sleepResolve = null;
    }
  }

  function sigHandler(signal) {
    logEvent(`Nightshift received ${signal}. Exiting immediately.`);
    control.stop = true;
    cancelSleep();
  }
  process.on('SIGINT', sigHandler);
  process.on('SIGTERM', sigHandler);

  for (let i = cycleCount; i < cycles && !control.stop; i++) {
    logEvent(`Nightshift starting cycle ${i + 1} of ${cycles}`);
    try {
      await scoutAndTriage();
      await fixerAndReporter();
      cycleCount = i + 1;
      saveCheckpoint({ ...loadCheckpoint(), cycleCount });
      logEvent('Cycle complete: agents finished run.');
    } catch (e) {
      logEvent('Error in nightshift run: ' + e.message);
      process.exitCode = 1;
    }
    if (!control.stop && i < cycles - 1) {
      await new Promise(resolve => {
        sleepTimer = setTimeout(resolve, intervalMs);
        sleepResolve = resolve;
      });
      sleepTimer = null;
      sleepResolve = null;
    }
  }
  logEvent('Nightshift exiting.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(err => {
    logEvent('Fatal error: ' + err.message);
    process.exitCode = 1;
  });
}
