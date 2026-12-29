import { useEffect, useRef, useState } from 'react'
import './App.css'

const suggestions = ['Microsoft', 'Patagonia', 'Notion', 'Local Coffee Co.', 'Stripe']

function GuardrailsView({ status, refresh, updateConfig, updateTool, runDemo, resolveApproval }) {
  if (!status) return <section className="guardrails-page"><p>Loading guardrail status…</p></section>
  const latest = status.executions[0]
  const remaining = Math.max(0, status.config.maxCostUsd - (latest?.estimatedCostUsd || 0))
  const pending = status.approvals.filter((approval) => approval.status === 'pending').length

  return (
    <section className="guardrails-page">
      <div className="guardrails-heading">
        <div><p className="eyebrow">CONTROL CENTER</p><h1>AI Agent Guardrails</h1></div>
        <div className="heading-actions"><span className="secure-badge">Server enforced</span><button type="button" onClick={refresh}>Refresh</button></div>
      </div>
      <div className="metrics-grid">
        <article><span>Steps per task</span><strong>{latest?.stepsUsed || 0} / {status.config.maxSteps}</strong><small>Maximum execution steps</small></article>
        <article><span>Estimated usage</span><strong>${(latest?.estimatedCostUsd || 0).toFixed(4)}</strong><small>Estimated, not provider-billed</small></article>
        <article><span>Remaining budget</span><strong>${remaining.toFixed(4)}</strong><small>Maximum ${status.config.maxCostUsd.toFixed(4)}</small></article>
        <article><span>Pending approvals</span><strong>{pending}</strong><small>Human decisions required</small></article>
      </div>
      <div className="guardrail-grid">
        <article className="guardrail-card">
          <div className="guardrail-card-head"><span className="guardrail-index">01</span><div><h2>Step limit</h2><p>Stops runaway agent loops</p></div></div>
          <label>Maximum steps per task<input type="number" min="1" max="100" value={status.config.maxSteps} onChange={(event) => updateConfig('maxSteps', event.target.value)} /></label>
          <button type="button" className="demo-button" onClick={() => runDemo('step_limit')}>Run step-limit demo</button>
        </article>
        <article className="guardrail-card">
          <div className="guardrail-card-head"><span className="guardrail-index">02</span><div><h2>Allowed tools</h2><p>Deny all unapproved tools</p></div></div>
          <div className="tool-list">{Object.entries(status.tools).map(([name, tool]) => (
            <label key={name}><span>{tool.label}<small>{tool.sensitive ? 'Sensitive' : 'Standard'}</small></span><input type="checkbox" checked={tool.enabled} onChange={(event) => updateTool(name, event.target.checked)} /></label>
          ))}</div>
          <button type="button" className="demo-button" onClick={() => runDemo('tool_denied')}>Attempt unauthorized tool</button>
        </article>
        <article className="guardrail-card">
          <div className="guardrail-card-head"><span className="guardrail-index">03</span><div><h2>Cost cap</h2><p>Prevents additional paid calls</p></div></div>
          <label>Maximum estimated cost (USD)<input type="number" min="0.001" step="0.001" value={status.config.maxCostUsd} onChange={(event) => updateConfig('maxCostUsd', event.target.value)} /></label>
          <button type="button" className="demo-button" onClick={() => runDemo('cost_limit')}>Run cost-limit demo</button>
        </article>
        <article className="guardrail-card approvals-card">
          <div className="guardrail-card-head"><span className="guardrail-index">04</span><div><h2>Human approval</h2><p>External actions require consent</p></div></div>
          {status.approvals.length ? status.approvals.slice(0, 5).map((approval) => (
            <div className={`approval-row ${approval.status}`} key={approval.id}>
              <div><strong>{approval.action}</strong><small>{approval.status} · {new Date(approval.createdAt).toLocaleTimeString()}</small></div>
              {approval.status === 'pending' && <div className="approval-actions"><button type="button" onClick={() => resolveApproval(approval.id, 'approve')}>Approve</button><button type="button" onClick={() => resolveApproval(approval.id, 'reject')}>Reject</button></div>}
            </div>
          )) : <p className="empty-approval">No approval requests yet.</p>}
          <button type="button" className="demo-button" onClick={() => runDemo('approval_required')}>Create approval demo</button>
        </article>
      </div>
      <div className="activity-grid">
        <article><h2>Execution history</h2>{status.executions.slice(0, 8).map((execution) => (
          <div className="history-row" key={execution.id}><span className={`state ${execution.status}`}>{execution.status}</span><div><strong>{execution.name}</strong><small>{execution.stepsUsed} steps · ${execution.estimatedCostUsd.toFixed(4)} estimated</small></div></div>
        ))}</article>
        <article><h2>Security activity</h2>{status.logs.slice(0, 10).map((log) => (
          <div className="log-row" key={log.id}><span className={/blocked|limit/i.test(log.type) ? 'danger' : ''}>{log.type.replaceAll('_', ' ')}</span><p>{log.message}</p><time>{new Date(log.timestamp).toLocaleTimeString()}</time></div>
        ))}</article>
      </div>
    </section>
  )
}

function App() {
  const [company, setCompany] = useState('')
  const [view, setView] = useState('research')
  const [guardrails, setGuardrails] = useState(null)
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [copied, setCopied] = useState(false)
  const timerRef = useRef(null)

  useEffect(() => () => clearInterval(timerRef.current), [])
  useEffect(() => { refreshGuardrails() }, [])

  async function refreshGuardrails() {
    try {
      const response = await fetch('/api/guardrails')
      if (response.ok) setGuardrails(await response.json())
    } catch {
      setGuardrails(null)
    }
  }

  async function updateConfig(field, value) {
    const body = field === 'maxSteps' ? { maxSteps: Number(value) } : { maxCostUsd: Number(value) }
    const response = await fetch('/api/guardrails/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (response.ok) setGuardrails(await response.json())
  }

  async function updateTool(tool, enabled) {
    const response = await fetch('/api/guardrails/tools', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [tool]: enabled }) })
    if (response.ok) setGuardrails(await response.json())
  }

  async function runDemo(kind) {
    await fetch(`/api/guardrails/demo/${kind}`, { method: 'POST' })
    await refreshGuardrails()
  }

  async function resolveApproval(id, decision) {
    await fetch(`/api/guardrails/approvals/${id}/${decision}`, { method: 'POST' })
    await refreshGuardrails()
  }

  function setResearchProgress() {
    const stages = ['Searching public sources', 'Checking official pages', 'Validating claims', 'Writing research brief']
    let index = 0
    setProgress(stages[index])
    timerRef.current = setInterval(() => {
      index = Math.min(index + 1, stages.length - 1)
      setProgress(stages[index])
    }, 1100)
  }

  async function research(event) {
    event?.preventDefault()
    const name = company.trim()
    if (!name) {
      setError('Enter a company or business name.')
      return
    }
    setError('')
    setReport(null)
    setLoading(true)
    setResearchProgress()
    try {
      const response = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company: name }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Research could not be completed.')
      setReport(data)
    } catch (err) {
      setError(err.message || 'Unable to connect to the research service.')
    } finally {
      clearInterval(timerRef.current)
      setLoading(false)
      setProgress('')
    }
  }

  function reportText() {
    if (!report) return ''
    return [
      `${report.company} - Business Research Brief`,
      `Generated: ${new Date(report.generatedAt).toLocaleString()}`,
      '', 'COMPANY OVERVIEW', `Industry: ${report.overview.industry}`,
      report.overview.description,
      `Products/services: ${report.overview.products.join('; ')}`,
      '', 'TARGET CUSTOMERS', ...report.targetCustomers.map((item) => `- ${item}`),
      '', 'ONLINE PRESENCE', `Website: ${report.onlinePresence.website || 'Not verified'}`,
      report.onlinePresence.observations,
      '', 'BUSINESS ANALYSIS', `Business model: ${report.businessAnalysis.businessModel}`,
      `Positioning: ${report.businessAnalysis.positioning}`,
      ...report.businessAnalysis.strengths.map((item) => `- ${item}`),
      '', 'AI-GENERATED GROWTH IDEAS',
      ...report.growthIdeas.flatMap((idea, index) => [
        `${index + 1}. ${idea.opportunity}`, `Action: ${idea.action}`,
        `Benefit: ${idea.benefit}`, `Implementation: ${idea.implementation}`,
      ]),
      '', 'SOURCES',
      ...report.sources.map((source) => `${source.id}. ${source.title} - ${source.publisher}: ${source.url}`),
      '', 'UNVERIFIED INFORMATION', ...report.unverified.map((item) => `- ${item}`),
    ].join('\n')
  }

  async function copyReport() {
    if (!report) return
    await navigator.clipboard.writeText(reportText())
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  function downloadReport() {
    if (!report) return
    const sourceLinks = report.sources.map((source) =>
      `<li><strong>${source.title}</strong> - ${source.publisher}<br><a href="${source.url}" target="_blank" rel="noreferrer">${source.url}</a></li>`
    ).join('')
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${report.company} Research Brief</title><style>body{font-family:Arial,sans-serif;max-width:760px;margin:48px auto;color:#172033;line-height:1.5;padding:0 24px}h1{font-size:28px}h2{font-size:18px;margin-top:26px;border-bottom:1px solid #ddd;padding-bottom:6px}.muted{color:#667085}.card{background:#f6f8fb;padding:16px;border-radius:8px;margin:12px 0}@media print{body{margin:20px}}</style></head><body><h1>${report.company} - Business Research Brief</h1><p class="muted">Generated ${new Date(report.generatedAt).toLocaleString()}</p><h2>Company Overview</h2><p><strong>Industry:</strong> ${report.overview.industry}</p><p>${report.overview.description}</p><h2>Products and Services</h2><ul>${report.overview.products.map((item) => `<li>${item}</li>`).join('')}</ul><h2>Target Customers</h2><ul>${report.targetCustomers.map((item) => `<li>${item}</li>`).join('')}</ul><h2>Online Presence</h2><p>${report.onlinePresence.website ? `<a href="${report.onlinePresence.website}">${report.onlinePresence.website}</a>` : 'Not verified'}</p><p>${report.onlinePresence.observations}</p><h2>Business Analysis</h2><p><strong>Business model:</strong> ${report.businessAnalysis.businessModel}</p><p><strong>Positioning:</strong> ${report.businessAnalysis.positioning}</p><h2>Three Growth Ideas</h2>${report.growthIdeas.map((idea, index) => `<div class="card"><strong>${index + 1}. ${idea.opportunity}</strong><p><strong>Action:</strong> ${idea.action}</p><p><strong>Benefit:</strong> ${idea.benefit}</p><p><strong>Implementation:</strong> ${idea.implementation}</p></div>`).join('')}<h2>Sources</h2><ol>${sourceLinks}</ol><h2>Unverified Information</h2><ul>${report.unverified.map((item) => `<li>${item}</li>`).join('')}</ul></body></html>`
    const blob = new Blob([html], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${report.company.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}-research-brief.html`
    link.click()
    URL.revokeObjectURL(url)
  }

  function clear() {
    setCompany('')
    setReport(null)
    setError('')
  }

  return (
    <main className="app-shell">
      <nav className="nav">
        <div className="brand"><span className="brand-mark">B</span><span>Briefly</span></div>
        <div className="nav-tabs">
          <button type="button" className={view === 'research' ? 'active' : ''} onClick={() => setView('research')}>Research</button>
          <button type="button" className={view === 'guardrails' ? 'active' : ''} onClick={() => setView('guardrails')}>Guardrails</button>
        </div>
      </nav>
      <section className="workspace">
        {view === 'guardrails' ? (
          <GuardrailsView
            status={guardrails}
            refresh={refreshGuardrails}
            updateConfig={updateConfig}
            updateTool={updateTool}
            runDemo={runDemo}
            resolveApproval={resolveApproval}
          />
        ) : (
        <>
        <aside className="sidebar">
          <div>
            <p className="eyebrow">NEW RESEARCH</p>
            <h1>Business<br />Research Agent</h1>
            <p className="intro">Turn public business information into a clear, cited growth brief.</p>
          </div>
          <form onSubmit={research} className="search-form">
            <label htmlFor="company">Company name</label>
            <div className="input-wrap"><input id="company" value={company} onChange={(event) => setCompany(event.target.value)} placeholder="e.g. Acme Analytics" maxLength={120} disabled={loading} /></div>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary-button" type="submit" disabled={loading}>
              {loading ? <><span className="spinner"></span>{progress}</> : <><span>Research company</span><span aria-hidden="true">→</span></>}
            </button>
          </form>
          <div className="suggestions">
            <p>Try an example</p>
            <div>{suggestions.map((name) => <button key={name} type="button" onClick={() => setCompany(name)} disabled={loading}>{name}</button>)}</div>
          </div>
        </aside>
        <section className="content">
          {!report && !loading && (
            <div className="empty-state"><div className="empty-icon">◎</div><p className="eyebrow">READY TO RESEARCH</p><h2>Your executive brief starts here</h2><p>Enter a company name to find public sources, summarize the business, and prepare growth opportunities.</p></div>
          )}
          {loading && (
            <div className="loading-state"><div className="loading-orbit"></div><p className="eyebrow">RESEARCH IN PROGRESS</p><h2>Building your business brief</h2><p>{progress}</p><div className="progress-track"><span></span></div></div>
          )}
          {report && (
            <div className="report">
              <header className="report-header">
                <div><p className="eyebrow">BUSINESS RESEARCH BRIEF</p><h2>{report.company}</h2><p className="meta">{new Date(report.generatedAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })} · {report.provider}</p></div>
                <div className="report-actions"><button type="button" onClick={copyReport}>{copied ? 'Copied!' : 'Copy'}</button><button type="button" className="download-button" onClick={downloadReport}>Download</button><button type="button" className="clear-button" onClick={clear} aria-label="Clear report">×</button></div>
              </header>
              <div className="report-grid">
                <article className="card overview-card"><div className="card-title"><span>01</span><h3>Company Overview</h3></div><div className="industry-pill">{report.overview.industry}</div><p>{report.overview.description}</p><h4>Main offerings</h4><ul>{report.overview.products.map((item) => <li key={item}>{item}</li>)}</ul></article>
                <article className="card"><div className="card-title"><span>02</span><h3>Target Customers</h3></div><ul className="audience-list">{report.targetCustomers.map((item) => <li key={item}>{item}</li>)}</ul><p className="analysis-note">Verified facts are separated from analytical customer estimates.</p></article>
                <article className="card"><div className="card-title"><span>03</span><h3>Online Presence</h3></div>{report.onlinePresence.website ? <a className="website" href={report.onlinePresence.website} target="_blank" rel="noreferrer">Visit website ↗</a> : <p className="analysis-note">Official website not verified</p>}{report.onlinePresence.socialProfiles.length > 0 && <div className="socials">{report.onlinePresence.socialProfiles.map((url) => <a key={url} href={url} target="_blank" rel="noreferrer">{new URL(url).hostname.replace(/^www\./, '')}</a>)}</div>}<p>{report.onlinePresence.observations}</p></article>
                <article className="card"><div className="card-title"><span>04</span><h3>Business Analysis</h3></div><p><strong>Model</strong><br />{report.businessAnalysis.businessModel}</p><p><strong>Positioning</strong><br />{report.businessAnalysis.positioning}</p><p><strong>Potential strengths</strong></p><ul>{report.businessAnalysis.strengths.map((item) => <li key={item}>{item}</li>)}</ul></article>
                <article className="card growth-card"><div className="card-title"><span>05</span><h3>Three Growth Ideas</h3><em>AI-generated</em></div>{report.growthIdeas.map((idea, index) => <div className="growth-item" key={idea.opportunity}><span className="growth-number">{index + 1}</span><div><h4>{idea.opportunity}</h4><p><strong>Action:</strong> {idea.action}</p><p><strong>Benefit:</strong> {idea.benefit}</p><p><strong>Implementation:</strong> {idea.implementation}</p></div></div>)}</article>
              </div>
              <div className="lower-grid"><article className="sources-card"><div className="card-title"><span>06</span><h3>Sources & Citations</h3></div>{report.sources.length ? <ol>{report.sources.map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer"><strong>{source.title}</strong><small>{source.publisher}</small></a></li>)}</ol> : <p>No external sources were retrieved.</p>}</article><article className="unverified-card"><div className="card-title"><span>07</span><h3>Unverified Information</h3></div><ul>{report.unverified.map((item) => <li key={item}>{item}</li>)}</ul></article></div>
            </div>
          )}
        </section>
        </>
        )}
      </section>
    </main>
  )
}

export default App
