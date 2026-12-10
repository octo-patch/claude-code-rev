const MINIMAX_API_HOSTS = new Set(['api.minimax.io', 'api.minimaxi.com', 'api.minimax.cn'])
const ADAPTIVE_MODELS = new Set(['MiniMax-M3.1-Flash', 'MiniMax-M4'])
const MINIMAX_EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max'])

export function isDirectMiniMaxTextRequest(url: URL, model: unknown): boolean {
  return url.protocol === 'https:' &&
    MINIMAX_API_HOSTS.has(url.host) &&
    ['/anthropic/v1/messages', '/v1/chat/completions'].includes(url.pathname) &&
    (typeof model === 'string' && (ADAPTIVE_MODELS.has(model) || model === 'MiniMax-M3'))
}

// Scope compatibility to the direct API, never to arbitrary gateways or legacy models.
export function normalizeMiniMaxRequest(
  input: string | URL | Request,
  init: RequestInit | undefined,
): RequestInit | undefined {
  const url = new URL(input instanceof Request ? input.url : String(input))
  if (
    url.protocol !== 'https:' ||
    !MINIMAX_API_HOSTS.has(url.host) ||
    !['/anthropic/v1/messages', '/v1/chat/completions'].includes(url.pathname) ||
    typeof init?.body !== 'string'
  ) {
    return init
  }

  const body = JSON.parse(init.body)
  if (!isDirectMiniMaxTextRequest(url, body.model)) return init

  const requiresAdaptiveThinking = ADAPTIVE_MODELS.has(body.model)
  if (requiresAdaptiveThinking || body.thinking?.type === 'enabled') {
    body.thinking = { type: 'adaptive' }
  }

  if (url.pathname === '/anthropic/v1/messages') {
    const outputConfig = { ...body.output_config }
    if (requiresAdaptiveThinking) {
      const effort = outputConfig.effort ?? 'max'
      if (!MINIMAX_EFFORTS.has(effort)) {
        throw new Error(`${body.model} effort must be low, medium, high, xhigh, or max`)
      }
      outputConfig.effort = effort
    } else {
      delete outputConfig.effort
    }
    if (Object.keys(outputConfig).length) body.output_config = outputConfig
    else delete body.output_config
  } else if (requiresAdaptiveThinking) {
    const effort = body.reasoning_effort ?? 'max'
    if (!MINIMAX_EFFORTS.has(effort)) {
      throw new Error(`${body.model} effort must be low, medium, high, xhigh, or max`)
    }
    body.reasoning_effort = effort
  } else {
    delete body.reasoning_effort
  }

  if (requiresAdaptiveThinking) {
    delete body.service_tier
    if (body.reasoning_split === false) delete body.reasoning_split
  }
  return { ...init, body: JSON.stringify(body) }
}
