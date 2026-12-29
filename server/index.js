import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateResearch } from './research.js';
import { guardrailEngine } from './guardrails.js';

const app = express();
const port = Number(process.env.PORT) || 8787;
app.use(cors());
app.use(express.json({ limit: '32kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post('/api/research', async (req, res) => {
  const company = typeof req.body?.company === 'string' ? req.body.company.trim() : '';
  if (!company) return res.status(400).json({ error: 'Please enter a company name.' });
  if (company.length > 120) return res.status(400).json({ error: 'Company name must be 120 characters or fewer.' });
  const execution = guardrailEngine.startExecution({ name: `Research ${company}`, mode: 'research', simulated: false });
  const searchStep = guardrailEngine.executeStep(execution.id, {
    tool: 'web_search',
    action: `Search public sources for ${company}`,
    tokens: 800,
  });
  if (!searchStep.allowed) {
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
      return res.status(422).json({ error: homepageStep.message, guardrail: homepageStep.reason, execution: homepageStep.execution });
    }
    guardrailEngine.finishExecution(execution.id, 'completed', 'Business research completed');
    return res.json(report);
  } catch (error) {
    console.error('[research] Failed:', error);
    guardrailEngine.finishExecution(execution.id, 'failed', 'The research service could not complete this request');
    return res.status(502).json({ error: 'The research service could not complete this request. Please try again.' });
  }
});

app.get('/api/guardrails', (_req, res) => res.json(guardrailEngine.getStatus()));

app.put('/api/guardrails/config', (req, res) => {
  try {
    return res.json(guardrailEngine.updateConfig(req.body || {}));
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.put('/api/guardrails/tools', (req, res) => {
  try {
    return res.json(guardrailEngine.updateTools(req.body || {}));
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
    return res.json({ approval, status: guardrailEngine.getStatus() });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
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
