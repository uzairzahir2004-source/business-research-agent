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
