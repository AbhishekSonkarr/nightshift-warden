import fs from 'fs';
import path from 'path';

export const LOG_PATH = process.env.RUN_LOG_FILE || path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../runs/night-shift.log');

export function logEvent(message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  fs.appendFileSync(LOG_PATH, line);
}

