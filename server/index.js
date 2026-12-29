import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateResearch } from './research.js';

const app = express();
const port = Number(process.env.PORT) || 8787;
app.use(cors());
app.use(express.json({ limit: '32kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post('/api/research', async (req, res) => {
  const company = typeof req.body?.company === 'string' ? req.body.company.trim() : '';
  if (!company) return res.status(400).json({ error: 'Please enter a company name.' });
  if (company.length > 120) return res.status(400).json({ error: 'Company name must be 120 characters or fewer.' });
  try {
    const report = await generateResearch(company);
    return res.json(report);
  } catch (error) {
    console.error('[research] Failed:', error);
    return res.status(502).json({ error: 'The research service could not complete this request. Please try again.' });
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
