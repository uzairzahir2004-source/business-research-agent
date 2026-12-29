import test from 'node:test'
import assert from 'node:assert/strict'
import { GuardrailEngine } from '../server/guardrails.js'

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
