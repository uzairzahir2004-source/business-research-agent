# Business Research Agent

A polished full-stack web application that researches a business using public web sources and generates a cited, one-page-style business brief.

## Features

- Business-name search with validation and example suggestions
- Public-source research with optional Tavily or Serper API providers
- Company overview, products, target customers, online presence, and business analysis
- Exactly three AI-generated growth ideas clearly separated from verified facts
- Cited sources and a dedicated unverified-information section
- Copy, downloadable HTML report, clear/reset, loading, and error states
- Responsive desktop and mobile interface
- Central server-side guardrails for execution steps, tools, cost, and human approval
- Interactive guardrail dashboard and four runnable demonstrations

## Technology

- React 19 and Vite
- Node.js and Express
- Public Bing RSS search fallback
- Optional Tavily or Serper search providers
- Node test runner

## Setup

Requirements: Node.js 20 or newer.

```powershell
npm install
copy .env.example .env
npm run dev:server
npm run dev
```

Open `http://localhost:5173`.

API keys are optional. Without a key, the application uses public Bing RSS search. For stronger search results, set one provider credential in `.env`:

```text
TAVILY_API_KEY=your_key
# or
SERPER_API_KEY=your_key
PORT=8787
```

Never commit `.env` or expose credentials in frontend code.

## Scripts

- `npm run dev` - start the Vite frontend
- `npm run dev:server` - start the Express API
- `npm test` - run automated tests
- `npm run lint` - run lint checks
- `npm run build` - create a production build
- `npm start` - start the production server (after building)

## Production

```powershell
npm run build
$env:NODE_ENV="production"
npm start
```

The application will be available at `http://localhost:8787`.

## Project Structure

```text
src/                 React interface and styles
server/index.js      Express API server
server/research.js   Search and report generation
tests/               Automated tests
```

## Known Limitations

- Public-search quality depends on available providers and network access.
- The application does not independently validate every snippet as authoritative.
- Target customers and growth recommendations are explicitly AI-generated analysis.
- HTML reports are printable and can be saved as PDF from the browser print dialog.

## AI Agent Guardrails

Open **Guardrails** in the dashboard to configure and demonstrate the server-side controls.

### Configuration

- `GUARDRAIL_MAX_STEPS` - maximum execution steps per task (default 8)
- `GUARDRAIL_MAX_COST_USD` - estimated cost budget per task (default 0.25 USD)
- `GUARDRAIL_COST_PER_TOKEN_USD` - simulated cost estimate per token (default 0.000002 USD)

The cost value is an estimate used for budget control. It is not the provider-billed amount.

### Demonstrations

The dashboard provides four demos:

1. **Step-limit demo** - temporarily reduces the limit to 2 and runs four steps.
2. **Unauthorized-tool demo** - attempts an unregistered `shell_execute` tool.
3. **Cost-limit demo** - submits an estimated call that exceeds a temporarily reduced budget.
4. **Human-approval demo** - creates a pending approval for a simulated publication action.

Approve or reject the pending demonstration in the dashboard. Rejection cancels execution. Timeouts and missing decisions never count as approval.

### Security APIs

- `GET /api/guardrails` - read configuration, tools, executions, approvals, and logs
- `PUT /api/guardrails/config` - update step or cost limits
- `PUT /api/guardrails/tools` - enable or disable tools
- `POST /api/guardrails/demo/:kind` - run a named simulation
- `POST /api/guardrails/approvals/:id/:decision` - approve or reject by ID

All enforcement is performed in `server/guardrails.js` and applied before paid or external operations.

## Quest 3 Evaluation

Open **Evaluation** in the dashboard or call:

```powershell
Invoke-RestMethod -Method Post http://127.0.0.1:8787/api/evaluation/run
```

The system executes exactly ten real-company questions through the same guarded research pipeline. Results are persisted in `data/business-agent.db`, exposed at `/api/evaluation/latest`, and downloadable as CSV from `/api/evaluation/export.csv`.

Scores combine matched key facts, citation coverage, and report completeness. They are rubric-based measurements, not proof of provider-level factual perfection. Token values and costs are estimates unless provider usage metadata is added.
