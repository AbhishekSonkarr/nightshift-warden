import fs from 'fs';
import path from 'path';

export const CHECKPOINT_PATH = process.env.STATE_FILE || path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../state/checkpoint.json');

export function loadCheckpoint() {
  try {
    if (!fs.existsSync(CHECKPOINT_PATH)) return { queue: [], processed: {}, in_progress: null };
    const data = JSON.parse(fs.readFileSync(CHECKPOINT_PATH, 'utf8'));
    // Crash-safe: reset any lingering in_progress item to pending
    if (data.in_progress) {
      if (data.queue && Array.isArray(data.queue)) {
        data.queue.unshift({ ...data.in_progress, status: 'pending', notes: 'Recovered from crash' });
      } else {
        data.queue = [{ ...data.in_progress, status: 'pending', notes: 'Recovered from crash' }];
      }
      data.in_progress = null;
    }
    return data;
  } catch (e) {
    console.error('Failed to load checkpoint:', e);
    return { queue: [], processed: {}, in_progress: null };
  }
}

export function saveCheckpoint(state) {
  const tmpPath = CHECKPOINT_PATH + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2));
  fs.renameSync(tmpPath, CHECKPOINT_PATH); // atomic replace
}

