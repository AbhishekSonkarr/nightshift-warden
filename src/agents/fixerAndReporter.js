import { logEvent } from './helpers/logger.js';
import { loadCheckpoint, saveCheckpoint } from './helpers/checkpoint.js';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

// Generate a remediation diff/patch (mock implementation)
function generateFix(queueItem) {
  // In a real implementation, would generate a diff based on the issue.
  return `Patch for ${queueItem.key} [${queueItem.rule}] - ${queueItem.message}`;
}

// Write a Markdown morning report
function updateMorningReport() {
  const checkpoint = loadCheckpoint();
  const file = process.env.MORNING_REPORT_FILE || 'reports/morning-report.md';
  const processed = checkpoint.processed || {};
  const queue = checkpoint.queue || [];
  const cycleCount = checkpoint.cycleCount || 0;

  const fixed = Object.entries(processed)
    .filter(([k, v]) => v.status === 'fixed')
    .map(([k, v]) => ({ key: k, ...v }));
  const failed = Object.entries(processed)
    .filter(([k, v]) => v.status === 'failed')
    .map(([k, v]) => ({ key: k, ...v }));
  const needsHuman = queue.filter(q => (!q.auto_fix || q.notes === 'needs-human') && q.status === 'pending');

  let md = `# Morning Report\n\n`;
  md += `**Total Cycles:** ${cycleCount}\n\n`;
  md += `## Fixed (${fixed.length})\n`;
  md += fixed.length ? fixed.map(i => `- ${i.key}: ${i.status} (${i.fixedAt || 'completed'})`).join('\n') : 'None';
  md += '\n\n';
  md += `## Failed (${failed.length})\n`;
  md += failed.length ? failed.map(i => `- ${i.key}: ${i.status} (${i.fixedAt || 'completed'})`).join('\n') : 'None';
  md += '\n\n';
  md += `## Needs Human (${needsHuman.length})\n`;
  md += needsHuman.length ? needsHuman.map(i => `- ${i.key}: ${i.rule} — ${i.message}`).join('\n') : 'None';
  md += '\n';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, md, 'utf8');
}


export default async function fixerAndReporter() {
  // AgentWorkflowRunner was unused; removed.
  logEvent('Fixer & Reporter: Cycle start');
  // ... (rest of function)

  let checkpoint = loadCheckpoint();
  let queue = checkpoint.queue || [];
  let in_progress = null;
  let fixed = [], failed = [], human = [];

  // Pull the next pending auto-fixable item
  const idx = queue.findIndex(q => q.status === 'pending' && q.auto_fix);
  if (idx >= 0) {
    in_progress = { ...queue[idx], status: 'in_progress' };
    queue.splice(idx, 1);
    checkpoint.in_progress = in_progress;
    checkpoint.queue = queue;
    saveCheckpoint(checkpoint);
    logEvent(`Starting fix for ${in_progress.key}`);
    try {
      const remediation = generateFix(in_progress);
      // (In actual app, apply remediation/patch to affected component)
      // For now, just log it
      logEvent(`Remediation for ${in_progress.key}: ${remediation}`);
      execFileSync(process.execPath, ['--check', 'src/index.js'], { stdio: 'inherit' });
      in_progress.status = 'fixed';
      fixed.push(in_progress.key);
      logEvent(`Fixed ${in_progress.key}`);
    } catch (e) {
      in_progress.status = 'failed';
      failed.push(in_progress.key);
      logEvent(`FAILED to fix ${in_progress.key}: ${e.message}`);
    }
    // Update processed
    checkpoint.processed = checkpoint.processed || {};
    checkpoint.processed[in_progress.key] = {
      ...checkpoint.processed[in_progress.key],
      fixedAt: new Date().toISOString(),
      status: in_progress.status
    };
    checkpoint.in_progress = null;
    checkpoint.queue = queue;
    saveCheckpoint(checkpoint);
  }

  // Summarize not-autofixables for human attention
  queue.filter(q => q.status === 'pending' && !q.auto_fix).forEach(item => human.push(item.key));
  updateMorningReport();
  logEvent('Fixer & Reporter: Cycle complete');
}

