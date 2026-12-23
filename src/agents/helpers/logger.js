import fs from 'fs';
import path from 'path';

export function getLogPath() {
  return process.env.RUN_LOG_FILE || path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../runs/night-shift.log');
}

export function logEvent(message) {
  const logPath = getLogPath();
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const line = `[${new Date().toISOString()}] ${message}\n`;
  fs.appendFileSync(logPath, line);
}

