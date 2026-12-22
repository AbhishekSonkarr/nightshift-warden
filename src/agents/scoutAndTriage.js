import { AgentWorkflowRunner } from '@future-agi/omega-core';
import { logEvent } from './helpers/logger.js';
import { loadCheckpoint, saveCheckpoint } from './helpers/checkpoint.js';

// ... (existing imports)

// Utility to fetch issues from SonarQube
async function getIssues() {
  const url = `${process.env.SONAR_HOST_URL}/api/issues/search?componentKeys=${process.env.SONAR_PROJECT_KEY}&resolved=false`;
  const res = await fetch(url, {
    headers: {
      'Authorization': `Basic ${Buffer.from(process.env.SONAR_TOKEN + ':').toString('base64')}`
    }
  });
  if (!res.ok) throw new Error('Failed to fetch from SonarQube: ' + res.statusText);
  return (await res.json()).issues;
}

// Utility to fetch Quality Gate status from SonarQube Cloud
async function getQualityGate() {
  const url = `${process.env.SONAR_HOST_URL}/api/qualitygates/project_status?projectKey=${process.env.SONAR_PROJECT_KEY}`;
  const res = await fetch(url, {
    headers: {
      'Authorization': `Basic ${Buffer.from(process.env.SONAR_TOKEN + ':').toString('base64')}`
    }
  });
  if (!res.ok) throw new Error('Failed to fetch Quality Gate: ' + res.statusText);
  return (await res.json()).projectStatus;
}

// Main agent logic: fetch, dedupe, classify, queue
async function scoutAndTriage() {
  if (!process.env.SONAR_TOKEN) {
    logEvent('SONAR_TOKEN not set: skipping SonarQube fetch.');
    return;
  }
  logEvent('Scout & Triage: Starting cycle');
  const checkpoint = loadCheckpoint();
  const processed = checkpoint.processed || {};
  let queue = checkpoint.queue || [];
  const issues = await getIssues();
  let newItems = 0;
  for (const issue of issues) {
    if (processed[issue.key]) continue; // already handled
    // Classify
    let auto_fix = (issue.type === 'CODE_SMELL' && issue.severity === 'MINOR') || (issue.type === 'BUG' && issue.severity === 'MINOR');
    const queueItem = {
      key: issue.key,
      rule: issue.rule,
      component: issue.component,
      message: issue.message,
      severity: issue.severity,
      type: issue.type,
      auto_fix,
      status: 'pending',
      notes: auto_fix ? 'auto-fixable' : 'needs-human',
    };
    queue.push(queueItem);
    processed[issue.key] = { triagedAt: new Date().toISOString(), auto_fix };
    logEvent(`Triaged issue ${issue.key}: ${queueItem.notes}`);
    newItems++;
  }
  checkpoint.queue = queue;
  checkpoint.processed = processed;
  saveCheckpoint(checkpoint);
  // Fetch and log Quality Gate status
  try {
    const qg = await getQualityGate();
    logEvent(`Quality Gate status: ${qg.status}`);
  } catch (e) {
    logEvent('Quality Gate fetch error: ' + e.message);
  }
  logEvent(`Scout & Triage: Added ${newItems} new items. Cycle complete.`);
}

export default scoutAndTriage;
