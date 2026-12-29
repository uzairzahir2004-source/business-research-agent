import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateResearch } from './research.js';
import { guardrailEngine } from './guardrails.js';
import {
  saveResearchTask,
  listResearchTasks,
  saveGuardrailConfig,
  saveToolPermission,
  saveApproval,
  listApprovals,
  saveEvaluationRun,
  getLatestEvaluation,
  loadGuardrailConfig,
  loadToolPermissions,
} from './database.js';
import { evaluationQuestions, evaluateActualAnswer } from './evaluation.js';

const app = express();
const port = Number(process.env.PORT) || 8787;

const persistedConfig = loadGuardrailConfig();
if (persistedConfig.maxSteps) guardrailEngine.config.maxSteps = Number(persistedConfig.maxSteps);
if (persistedConfig.maxCostUsd) guardrailEngine.config.maxCostUsd = Number(persistedConfig.maxCostUsd);
if (persistedConfig.costPerTokenUsd) guardrailEngine.config.costPerTokenUsd = Number(persistedConfig.costPerTokenUsd);
for (const permission of loadToolPermissions()) {
  if (Object.hasOwn(guardrailEngine.tools, permission.name)) {
    guardrailEngine.tools[permission.name].enabled = Boolean(permission.enabled);
  }
}
guardrailEngine.approvals = listApprovals();
app.use(cors());
app.use(express.json({ limit: '32kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post('/api/research', async (req, res) => {
  const company = typeof req.body?.company === 'string' ? req.body.company.trim() : '';
  if (!company) return res.status(400).json({ error: 'Please enter a company name.' });
  if (company.length > 120) return res.status(400).json({ error: 'Company name must be 120 characters or fewer.' });
  const execution = guardrailEngine.startExecution({ name: `Research ${company}`, mode: 'research', simulated: false });
  const taskId = `research-${Date.now()}-${company.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30)}`;
  const createdAt = new Date().toISOString();
  saveResearchTask({ id: taskId, company, status: 'running', createdAt, execution });
  const searchStep = guardrailEngine.executeStep(execution.id, {
    tool: 'web_search',
    action: `Search public sources for ${company}`,
    tokens: 800,
  });
  if (!searchStep.allowed) {
    saveResearchTask({ id: taskId, company, status: 'blocked', createdAt, completedAt: new Date().toISOString(), execution: searchStep.execution });
    return res.status(422).json({ error: searchStep.message, guardrail: searchStep.reason, execution: searchStep.execution });
  }
  try {
    const report = await generateResearch(company);
    const homepageStep = guardrailEngine.executeStep(execution.id, {
      tool: 'fetch_homepage',
      action: `Inspect homepage sources for ${company}`,
      tokens: 500,
    });
    if (!homepageStep.allowed) {
      saveResearchTask({ id: taskId, company, status: 'blocked', createdAt, completedAt: new Date().toISOString(), execution: homepageStep.execution });
      return res.status(422).json({ error: homepageStep.message, guardrail: homepageStep.reason, execution: homepageStep.execution });
    }
    guardrailEngine.finishExecution(execution.id, 'completed', 'Business research completed');
    saveResearchTask({ id: taskId, company, status: 'completed', report, createdAt, completedAt: new Date().toISOString(), execution });
    return res.json(report);
  } catch (error) {
    console.error('[research] Failed:', error);
    guardrailEngine.finishExecution(execution.id, 'failed', 'The research service could not complete this request');
    saveResearchTask({ id: taskId, company, status: 'failed', createdAt, completedAt: new Date().toISOString(), execution });
    return res.status(502).json({ error: 'The research service could not complete this request. Please try again.' });
  }
});

app.get('/api/history', (_req, res) => res.json({ tasks: listResearchTasks() }));

app.get('/api/dashboard', (_req, res) => {
  const tasks = listResearchTasks();
  const status = guardrailEngine.getStatus();
  const evaluation = getLatestEvaluation();
  res.json({
    totalResearchTasks: tasks.length,
    completedTasks: tasks.filter((task) => task.status === 'completed').length,
    failedTasks: tasks.filter((task) => task.status === 'failed' || task.status === 'blocked').length,
    agentStatus: 'online',
    pendingApprovals: status.approvals.filter((approval) => approval.status === 'pending').length,
    estimatedUsage: tasks.reduce((sum, task) => sum + (task.execution?.estimatedCostUsd || 0), 0),
    overallAccuracy: evaluation?.summary?.overallAccuracy ?? null,
    averageExecutionTimeMs: evaluation?.summary?.averageExecutionTimeMs ?? null,
  });
});

app.get('/api/guardrails', (_req, res) => res.json(guardrailEngine.getStatus()));

app.put('/api/guardrails/config', (req, res) => {
  try {
    const status = guardrailEngine.updateConfig(req.body || {});
    saveGuardrailConfig(status.config);
    return res.json(status);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.put('/api/guardrails/tools', (req, res) => {
  try {
    const status = guardrailEngine.updateTools(req.body || {});
    for (const [name, tool] of Object.entries(status.tools)) saveToolPermission(name, tool.enabled);
    return res.json(status);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.post('/api/guardrails/demo/:kind', (req, res) => {
  try {
    return res.json(guardrailEngine.demo(req.params.kind));
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.post('/api/guardrails/approvals/:id/:decision', (req, res) => {
  try {
    const approval = guardrailEngine.resolveApproval(req.params.id, req.params.decision);
    saveApproval(approval);
    return res.json({ approval, status: guardrailEngine.getStatus() });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.get('/api/evaluation/questions', (_req, res) => {
  res.json({ count: evaluationQuestions.length, questions: evaluationQuestions });
});

app.get('/api/evaluation/latest', (_req, res) => {
  res.json(getLatestEvaluation() || { status: 'not_run', summary: null, results: [] });
});

app.post('/api/evaluation/run', async (_req, res) => {
  const run = {
    id: `evaluation-${Date.now()}`,
    status: 'running',
    startedAt: new Date().toISOString(),
    completedAt: null,
    results: [],
  };
  saveEvaluationRun(run);
  const results = [];

  for (const question of evaluationQuestions) {
    const started = Date.now();
    const execution = guardrailEngine.startExecution({
      name: `Evaluation ${question.id}: ${question.company}`,
      mode: 'evaluation',
      simulated: false,
    });
    let report = null;
    let status = 'failed';
    let errorMessage = null;

    const searchStep = guardrailEngine.executeStep(execution.id, {
      tool: 'web_search',
      action: `Evaluate public sources for ${question.company}`,
      tokens: 900,
    });
    if (!searchStep.allowed) {
      status = 'blocked';
      errorMessage = searchStep.message;
    } else {
      try {
        report = await generateResearch(question.company);
        const homepageStep = guardrailEngine.executeStep(execution.id, {
          tool: 'fetch_homepage',
          action: `Evaluate homepage sources for ${question.company}`,
          tokens: 500,
        });
        if (!homepageStep.allowed) {
          status = 'blocked';
          errorMessage = homepageStep.message;
        } else {
          guardrailEngine.finishExecution(execution.id, 'completed', `Evaluation ${question.id} completed`);
          status = 'completed';
        }
      } catch (error) {
        status = 'failed';
        errorMessage = error.message;
        guardrailEngine.finishExecution(execution.id, 'failed', error.message);
      }
    }

    const elapsedMs = Date.now() - started;
    const inputTokens = 900;
    const outputTokens = report ? 500 : 0;
    const totalTokens = inputTokens + outputTokens;
    const estimatedCost = totalTokens * guardrailEngine.config.costPerTokenUsd;
    const measured = report
      ? evaluateActualAnswer(question, report)
      : {
        questionId: question.id,
        company: question.company,
        question: question.question,
        expectedAnswer: question.expectedAnswer,
        actualAnswer: '',
        accuracyScore: 0,
        factualCorrectness: 0,
        completeness: 0,
        citationCoverage: 0,
        citations: 0,
        unsupportedClaims: 1,
        evaluationNotes: 'Task did not produce an answer.',
      };

    results.push({
      ...measured,
      actualAnswer: report ? measured.actualAnswer : '',
      inputTokens,
      outputTokens,
      totalTokens,
      estimatedCost,
      executionTimeMs: elapsedMs,
      executionStatus: status,
      error: errorMessage,
      citationsList: report?.sources || [],
      completedAt: new Date().toISOString(),
    });
  }

  const completed = results.filter((result) => result.executionStatus === 'completed');
  const failed = results.length - completed.length;
  const average = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const costs = results.map((result) => result.estimatedCost);
  const times = results.map((result) => result.executionTimeMs);
  const summary = {
    totalQuestions: 10,
    completedQuestions: completed.length,
    failedQuestions: failed,
    overallAccuracy: Number(average(results.map((result) => result.accuracyScore)).toFixed(2)),
    averageFactualCorrectness: Number(average(results.map((result) => result.factualCorrectness)).toFixed(2)),
    averageCompleteness: Number(average(results.map((result) => result.completeness)).toFixed(2)),
    citationCoverage: Number(average(results.map((result) => result.citationCoverage)).toFixed(2)),
    unsupportedClaims: results.reduce((sum, result) => sum + result.unsupportedClaims, 0),
    totalEstimatedCost: Number(costs.reduce((sum, cost) => sum + cost, 0).toFixed(6)),
    averageEstimatedCost: Number(average(costs).toFixed(6)),
    highestCostTask: costs.length ? Math.max(...costs) : null,
    lowestCostTask: costs.length ? Math.min(...costs) : null,
    averageExecutionTimeMs: Number(average(times).toFixed(2)),
    fastestTaskMs: times.length ? Math.min(...times) : null,
    slowestTaskMs: times.length ? Math.max(...times) : null,
  };
  run.status = 'completed';
  run.completedAt = new Date().toISOString();
  run.summary = summary;
  run.results = results;
  saveEvaluationRun(run);
  res.json(run);
});

app.get('/api/evaluation/export.csv', (_req, res) => {
  const evaluation = getLatestEvaluation();
  const results = evaluation?.results || [];
  const headers = [
    'Question ID', 'Company', 'Evaluation Question', 'Expected Answer', 'Actual Answer',
    'Accuracy Score', 'Citation Coverage', 'Unsupported Claims', 'Input Tokens',
    'Output Tokens', 'Estimated Cost', 'Execution Time (ms)', 'Execution Status', 'Evaluation Notes',
  ];
  const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const rows = results.map((result) => [
    result.questionId,
    result.company,
    result.question,
    result.expectedAnswer,
    result.actualAnswer,
    result.accuracyScore,
    result.citationCoverage,
    result.unsupportedClaims,
    result.inputTokens,
    result.outputTokens,
    result.estimatedCost,
    result.executionTimeMs,
    result.executionStatus,
    result.evaluationNotes,
  ]);
  const csv = [headers, ...rows].map((row) => row.map(escape).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="business-agent-evaluation.csv"');
  res.send(csv);
});

if (process.env.NODE_ENV === 'production') {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const dist = path.resolve(__dirname, '../dist');
  app.use(express.static(dist));
  app.use((req, res, next) => {
    if (req.method === 'GET' && req.accepts('html')) return res.sendFile(path.join(dist, 'index.html'));
    return next();
  });
}

app.listen(port, () => console.log(`Business Research Agent API listening on http://localhost:${port}`));
