import test from 'node:test'
import assert from 'node:assert/strict'
import { GuardrailEngine } from '../server/guardrails.js'
import { evaluationQuestions, evaluateActualAnswer } from '../server/evaluation.js'

test('step limit stops execution after configured steps', () => {
  const engine = new GuardrailEngine()
  engine.updateConfig({ maxSteps: 2 })
  const execution = engine.startExecution({ name: 'test' })
  assert.equal(engine.executeStep(execution.id, { tool: 'web_search' }).allowed, true)
  assert.equal(engine.executeStep(execution.id, { tool: 'web_search' }).allowed, true)
  const blocked = engine.executeStep(execution.id, { tool: 'web_search' })
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.reason, 'step_limit')
})

test('unknown or disabled tools are denied and logged', () => {
  const engine = new GuardrailEngine()
  const unknown = engine.startExecution({ name: 'unknown tool' })
  const denied = engine.executeStep(unknown.id, { tool: 'shell_execute' })
  assert.equal(denied.reason, 'tool_denied')
  assert.ok(engine.logs.some((log) => log.type === 'blocked_tool'))

  engine.updateTools({ web_search: false })
  const disabled = engine.startExecution({ name: 'disabled tool' })
  const blocked = engine.executeStep(disabled.id, { tool: 'web_search' })
  assert.equal(blocked.reason, 'tool_denied')
})

test('cost cap prevents execution when estimated cost is exceeded', () => {
  const engine = new GuardrailEngine()
  engine.updateConfig({ maxCostUsd: 0.001 })
  const execution = engine.startExecution({ name: 'cost test' })
  const blocked = engine.executeStep(execution.id, {
    tool: 'web_search',
    tokens: 1000,
    estimatedCostUsd: 0.002,
  })
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.reason, 'cost_limit')
  assert.match(blocked.message, /No additional paid API call/)
})

test('sensitive actions require approval and rejection cancels execution', () => {
  const engine = new GuardrailEngine()
  engine.updateTools({ publish_content: true })
  const execution = engine.startExecution({ name: 'approval test' })
  const pending = engine.executeStep(execution.id, {
    tool: 'publish_content',
    action: 'Publish content publicly',
  })
  assert.equal(pending.reason, 'approval_required')
  const rejected = engine.resolveApproval(pending.approval.id, 'reject')
  assert.equal(rejected.status, 'rejected')
  assert.equal(engine.executions.find((item) => item.id === execution.id).status, 'rejected')
})

test('approval approve grants explicit execution consent', () => {
  const engine = new GuardrailEngine()
  engine.updateTools({ publish_content: true })
  const execution = engine.startExecution({ name: 'approval test' })
  const pending = engine.executeStep(execution.id, {
    tool: 'publish_content',
    action: 'Send a public announcement',
  })
  const approved = engine.resolveApproval(pending.approval.id, 'approve')
  assert.equal(approved.status, 'approved')
  assert.equal(engine.executions.find((item) => item.id === execution.id).status, 'running')
})

test('evaluation dataset contains exactly ten real-company questions', () => {
  assert.equal(evaluationQuestions.length, 10)
  assert.equal(new Set(evaluationQuestions.map((item) => item.id)).size, 10)
})

test('evaluation scoring uses generated evidence and reports missing sources', () => {
  const question = evaluationQuestions[0]
  const report = {
    overview: { description: 'Microsoft technology company with Microsoft 365 and Azure', industry: 'Technology', products: ['Cloud'] },
    targetCustomers: ['Organizations'],
    onlinePresence: { website: 'https://www.microsoft.com', observations: 'Official Microsoft website' },
    businessAnalysis: { businessModel: 'Subscription', positioning: 'Cloud leader' },
    growthIdeas: [{ opportunity: 'Growth', action: 'Action', benefit: 'Benefit', implementation: 'Steps' }, { opportunity: 'Growth 2' }, { opportunity: 'Growth 3' }],
    sources: [{ url: 'https://www.microsoft.com' }],
    unverified: ['Financial details unavailable'],
  }
  const result = evaluateActualAnswer(question, report)
  assert.ok(result.accuracyScore >= 0 && result.accuracyScore <= 100)
  assert.equal(result.citationCoverage, 65)
})
