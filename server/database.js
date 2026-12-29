import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dataDirectory = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDirectory, { recursive: true });
const databasePath = path.join(dataDirectory, 'business-agent.db');
const db = new DatabaseSync(databasePath);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS research_tasks (
    id TEXT PRIMARY KEY,
    company TEXT NOT NULL,
    status TEXT NOT NULL,
    report_json TEXT,
    execution_json TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
  );
  CREATE TABLE IF NOT EXISTS guardrail_config (
    config_key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tool_permissions (
    name TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY,
    execution_id TEXT,
    tool TEXT NOT NULL,
    action TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    resolved_at TEXT
  );
  CREATE TABLE IF NOT EXISTS evaluation_runs (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    started_at TEXT NOT NULL,
    completed_at TEXT,
    summary_json TEXT,
    results_json TEXT
  );
`);

const guardrailColumns = db.prepare('PRAGMA table_info(guardrail_config)').all();
if (guardrailColumns.some((column) => column.name === 'key') && !guardrailColumns.some((column) => column.name === 'config_key')) {
  db.exec('ALTER TABLE guardrail_config RENAME COLUMN key TO config_key');
}

export function saveResearchTask(task) {
  db.prepare(`
    INSERT OR REPLACE INTO research_tasks (id, company, status, report_json, execution_json, created_at, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    task.id,
    task.company,
    task.status,
    task.report ? JSON.stringify(task.report) : null,
    task.execution ? JSON.stringify(task.execution) : null,
    task.createdAt,
    task.completedAt || null,
  );
}

export function listResearchTasks(limit = 100) {
  return db.prepare('SELECT * FROM research_tasks ORDER BY created_at DESC LIMIT ?').all(limit).map((row) => ({
    id: row.id,
    company: row.company,
    status: row.status,
    report: row.report_json ? JSON.parse(row.report_json) : null,
    execution: row.execution_json ? JSON.parse(row.execution_json) : null,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  }));
}

export function saveGuardrailConfig(config) {
  const statement = db.prepare(`
    INSERT OR REPLACE INTO guardrail_config (config_key, value, updated_at) VALUES (?, ?, ?)
  `);
  for (const [key, value] of Object.entries(config)) {
    statement.run(key, String(value), new Date().toISOString());
  }
}

export function loadGuardrailConfig() {
  const rows = db.prepare('SELECT config_key, value FROM guardrail_config').all();
  const config = {};
  for (const row of rows) config[row.config_key] = row.value;
  return config;
}

export function saveToolPermission(name, enabled) {
  db.prepare(`
    INSERT OR REPLACE INTO tool_permissions (name, enabled, updated_at) VALUES (?, ?, ?)
  `).run(name, enabled ? 1 : 0, new Date().toISOString());
}

export function loadToolPermissions() {
  return db.prepare('SELECT name, enabled FROM tool_permissions').all();
}

export function saveApproval(approval) {
  db.prepare(`
    INSERT OR REPLACE INTO approvals (id, execution_id, tool, action, status, created_at, resolved_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    approval.id,
    approval.executionId,
    approval.tool,
    approval.action,
    approval.status,
    approval.createdAt,
    approval.resolvedAt || null,
  );
}

export function listApprovals() {
  return db.prepare('SELECT * FROM approvals ORDER BY created_at DESC').all().map((row) => ({
    id: row.id,
    executionId: row.execution_id,
    tool: row.tool,
    action: row.action,
    status: row.status,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  }));
}

export function saveEvaluationRun(run) {
  db.prepare(`
    INSERT OR REPLACE INTO evaluation_runs (id, status, started_at, completed_at, summary_json, results_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    run.id,
    run.status,
    run.startedAt,
    run.completedAt || null,
    run.summary ? JSON.stringify(run.summary) : null,
    run.results ? JSON.stringify(run.results) : null,
  );
}

export function getLatestEvaluation() {
  const row = db.prepare('SELECT * FROM evaluation_runs ORDER BY started_at DESC LIMIT 1').get();
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    summary: row.summary_json ? JSON.parse(row.summary_json) : null,
    results: row.results_json ? JSON.parse(row.results_json) : null,
  };
}
