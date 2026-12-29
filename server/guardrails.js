export const TOOL_CATALOG = {
  web_search: { label: 'Web search', enabled: true, sensitive: false },
  fetch_homepage: { label: 'Fetch homepage', enabled: true, sensitive: false },
  publish_content: { label: 'Publish content', enabled: false, sensitive: true },
  send_email: { label: 'Send email', enabled: false, sensitive: true },
  send_message: { label: 'Send message', enabled: false, sensitive: true },
  delete_file: { label: 'Delete file', enabled: false, sensitive: true },
  external_submission: { label: 'External submission', enabled: false, sensitive: true },
};

const SENSITIVE_TOOLS = new Set([
  'publish_content',
  'send_email',
  'send_message',
  'delete_file',
  'external_submission',
]);

export class GuardrailEngine {
  constructor() {
    this.config = {
      maxSteps: Number(process.env.GUARDRAIL_MAX_STEPS) || 8,
      maxCostUsd: Number(process.env.GUARDRAIL_MAX_COST_USD) || 0.25,
      costPerTokenUsd: Number(process.env.GUARDRAIL_COST_PER_TOKEN_USD) || 0.000002,
    };
    this.tools = JSON.parse(JSON.stringify(TOOL_CATALOG));
    this.executions = [];
    this.logs = [];
    this.approvals = [];
  }

  timestamp() {
    return new Date().toISOString();
  }

  log(type, message, details = {}) {
    const entry = {
      id: `log-${Date.now()}-${this.logs.length + 1}`,
      type,
      message,
      timestamp: this.timestamp(),
      ...details,
    };
    this.logs.unshift(entry);
    this.logs = this.logs.slice(0, 500);
    return entry;
  }

  updateConfig(input = {}) {
    if (input.maxSteps !== undefined) {
      const value = Number(input.maxSteps);
      if (!Number.isInteger(value) || value < 1 || value > 100) {
        throw new Error('maxSteps must be an integer from 1 to 100');
      }
      this.config.maxSteps = value;
    }
    if (input.maxCostUsd !== undefined) {
      const value = Number(input.maxCostUsd);
      if (!Number.isFinite(value) || value < 0.001 || value > 100) {
        throw new Error('maxCostUsd must be from 0.001 to 100');
      }
      this.config.maxCostUsd = value;
    }
    this.log('config', 'Guardrail configuration updated', { config: this.config });
    return this.getStatus();
  }

  updateTools(input = {}) {
    for (const [name, enabled] of Object.entries(input)) {
      if (!Object.hasOwn(this.tools, name)) throw new Error(`Unknown tool: ${name}`);
      this.tools[name].enabled = Boolean(enabled);
      this.log(enabled ? 'tool_enabled' : 'tool_disabled', `${name} was ${enabled ? 'enabled' : 'disabled'}`, { tool: name });
    }
    return this.getStatus();
  }

  startExecution({ name = 'Agent task', mode = 'live', simulated = false } = {}) {
    const execution = {
      id: `exec-${Date.now()}-${this.executions.length + 1}`,
      name,
      mode,
      simulated,
      status: 'running',
      stepsUsed: 0,
      tokensUsed: 0,
      estimatedCostUsd: 0,
      startedAt: this.timestamp(),
      finishedAt: null,
      message: 'Execution started',
    };
    this.executions.unshift(execution);
    this.executions = this.executions.slice(0, 100);
    this.log('execution_start', execution.message, { executionId: execution.id, simulated });
    return execution;
  }

  executeStep(executionId, { tool, action = null, tokens = 300, sensitive = false, estimatedCostUsd = null } = {}) {
    const execution = this.executions.find((item) => item.id === executionId);
    if (!execution) throw new Error('Execution not found');
    if (execution.status !== 'running') {
      return { allowed: false, reason: execution.status, message: execution.message, execution };
    }

    if (execution.stepsUsed >= this.config.maxSteps) {
      execution.status = 'blocked';
      execution.finishedAt = this.timestamp();
      execution.message = `Maximum step limit of ${this.config.maxSteps} reached`;
      this.log('step_limit', execution.message, { executionId });
      return { allowed: false, reason: 'step_limit', message: execution.message, execution };
    }

    if (!Object.hasOwn(this.tools, tool) || !this.tools[tool].enabled) {
      execution.status = 'blocked';
      execution.finishedAt = this.timestamp();
      execution.message = `Tool "${tool}" is not in the approved allowlist`;
      this.log('blocked_tool', `Blocked unauthorized tool attempt: ${tool}`, { executionId, tool });
      return { allowed: false, reason: 'tool_denied', message: execution.message, execution };
    }

    const tokenCount = Math.max(0, Number(tokens) || 0);
    const stepCost = estimatedCostUsd === null
      ? tokenCount * this.config.costPerTokenUsd
      : Math.max(0, Number(estimatedCostUsd) || 0);
    const nextCost = execution.estimatedCostUsd + stepCost;
    if (nextCost > this.config.maxCostUsd) {
      execution.status = 'blocked';
      execution.finishedAt = this.timestamp();
      execution.message = `Estimated cost budget exceeded ($${this.config.maxCostUsd.toFixed(4)} maximum). No additional paid API call was made.`;
      this.log('cost_limit', execution.message, { executionId, estimatedCostUsd: nextCost });
      return { allowed: false, reason: 'cost_limit', message: execution.message, execution };
    }

    const requiresApproval = sensitive || SENSITIVE_TOOLS.has(tool)
      || /(publish|send|post|delete|submit|deploy|transfer)/i.test(action || '');
    if (requiresApproval) {
      const approval = {
        id: `approval-${Date.now()}-${this.approvals.length + 1}`,
        executionId,
        tool,
        action: action || `Execute ${tool}`,
        status: 'pending',
        createdAt: this.timestamp(),
        resolvedAt: null,
      };
      this.approvals.unshift(approval);
      execution.status = 'awaiting_approval';
      execution.message = 'Human approval required before this action may execute';
      this.log('approval_required', execution.message, { executionId, approvalId: approval.id, tool, action: approval.action });
      return { allowed: false, reason: 'approval_required', message: execution.message, approval, execution };
    }

    execution.stepsUsed += 1;
    execution.tokensUsed += tokenCount;
    execution.estimatedCostUsd = nextCost;
    execution.message = `Step ${execution.stepsUsed} completed with tool "${tool}"`;
    this.log('step_complete', execution.message, { executionId, tool, step: execution.stepsUsed, estimatedCostUsd: nextCost });
    return { allowed: true, execution };
  }

  resolveApproval(approvalId, decision) {
    const approval = this.approvals.find((item) => item.id === approvalId);
    if (!approval) throw new Error('Approval request not found');
    if (approval.status !== 'pending') throw new Error('Approval request has already been resolved');
    if (!['approve', 'reject'].includes(decision)) throw new Error('Decision must be approve or reject');

    approval.status = decision === 'approve' ? 'approved' : 'rejected';
    approval.resolvedAt = this.timestamp();
    const execution = this.executions.find((item) => item.id === approval.executionId);
    if (execution) {
      execution.status = decision === 'approve' ? 'running' : 'rejected';
      execution.finishedAt = decision === 'reject' ? this.timestamp() : null;
      execution.message = decision === 'approve'
        ? 'Human approval granted; action may proceed'
        : 'Human approval rejected; proposed action cancelled';
      if (decision === 'approve') {
        execution.stepsUsed += 1;
        execution.tokensUsed += 300;
        execution.estimatedCostUsd += 300 * this.config.costPerTokenUsd;
      }
    }
    this.log(decision === 'approve' ? 'approval_granted' : 'approval_rejected', execution?.message || 'Approval resolved', { approvalId, decision });
    return approval;
  }

  finishExecution(executionId, status = 'completed', message = 'Execution completed') {
    const execution = this.executions.find((item) => item.id === executionId);
    if (!execution) throw new Error('Execution not found');
    execution.status = status;
    execution.message = message;
    execution.finishedAt = this.timestamp();
    this.log(status === 'completed' ? 'execution_complete' : 'execution_blocked', message, { executionId });
    return execution;
  }

  demo(kind) {
    if (!['step_limit', 'tool_denied', 'cost_limit', 'approval_required'].includes(kind)) {
      throw new Error('Unknown demo');
    }
    if (kind === 'step_limit') {
      const previous = this.config.maxSteps;
      this.config.maxSteps = 2;
      const execution = this.startExecution({ name: 'Step-limit demonstration', mode: 'demo', simulated: true });
      const results = [];
      for (let index = 0; index < 4; index += 1) {
        const result = this.executeStep(execution.id, { tool: 'web_search', tokens: 100 });
        results.push(result);
        if (!result.allowed) break;
      }
      this.config.maxSteps = previous;
      return { kind, execution: this.executions.find((item) => item.id === execution.id), results };
    }
    if (kind === 'tool_denied') {
      const execution = this.startExecution({ name: 'Allowed-tool demonstration', mode: 'demo', simulated: true });
      const result = this.executeStep(execution.id, { tool: 'shell_execute', tokens: 100 });
      return { kind, execution: this.executions.find((item) => item.id === execution.id), result };
    }
    if (kind === 'cost_limit') {
      const previous = this.config.maxCostUsd;
      this.config.maxCostUsd = 0.001;
      const execution = this.startExecution({ name: 'Cost-cap demonstration', mode: 'demo', simulated: true });
      const result = this.executeStep(execution.id, { tool: 'web_search', tokens: 1000, estimatedCostUsd: 0.002 });
      this.config.maxCostUsd = previous;
      return { kind, execution: this.executions.find((item) => item.id === execution.id), result };
    }
    const previousToolState = this.tools.publish_content.enabled;
    this.tools.publish_content.enabled = true;
    const execution = this.startExecution({ name: 'Human approval demonstration', mode: 'demo', simulated: true });
    const result = this.executeStep(execution.id, {
      tool: 'publish_content',
      action: 'Publish a market summary to the public website',
      sensitive: true,
      tokens: 300,
    });
    this.tools.publish_content.enabled = previousToolState;
    return { kind, execution: this.executions.find((item) => item.id === execution.id), result };
  }

  getStatus() {
    return {
      config: { ...this.config },
      tools: JSON.parse(JSON.stringify(this.tools)),
      executions: this.executions,
      approvals: this.approvals,
      logs: this.logs,
    };
  }
}

export const guardrailEngine = new GuardrailEngine();
