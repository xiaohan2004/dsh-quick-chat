/**
 * @local/dsh-quick-chat — Host half.
 *
 * A stateless chat bridge: the browser panel keeps the whole conversation in
 * memory and POSTs it to the SSE route registered here; this half forwards the
 * request to the selected (or default) model through the `llm` service and
 * streams the answer back as Server-Sent Events — including usage and timing
 * facts so the panel can show token statistics. Nothing is written to disk
 * and no Session is created — the Host half holds no conversation state.
 */
import { randomUUID } from 'node:crypto'

/** Route prefix; distinct from the SPA, the /api gateway, and package assets. */
const CHAT_PATH = '/dsh-quick-chat-api/chat'
const CATALOG_PATH = '/dsh-quick-chat-api/catalog'

/** Request guards: a temporary chat needs generous but bounded requests. */
const MAX_MESSAGES = 200
const MAX_MESSAGE_CHARS = 32_000
const MAX_BODY_CHARS = 2_000_000
/** How long the model catalog (providers × models) stays cached in memory. */
const CATALOG_TTL_MS = 30_000
/** Upper bound on the best-effort exact-route model metadata lookup. */
const MODEL_INFO_TIMEOUT_MS = 2_000

const SYSTEM_PROMPT =
  'You are a helpful assistant in a temporary chat window. ' +
  'Answer helpfully and concisely in the language the user writes in. ' +
  'You have no tools and no access to any files or sessions.'

export const inject = ['webServer', 'llm', 'agentDefaultModel']

/** Plain history entry from the browser. */
// { role: 'user' | 'assistant', text: string }

/**
 * Validate the posted history and project it onto LLM request messages.
 * User turns become identity-free request inputs; assistant turns become
 * detached durable-shaped messages the adapters accept as history.
 */
function toRequestMessages(history, provider, model) {
  if (!Array.isArray(history) || history.length === 0) {
    throw new Error('history must be a non-empty array')
  }
  if (history.length > MAX_MESSAGES) {
    throw new Error(`history exceeds ${MAX_MESSAGES} messages`)
  }
  if (history[0]?.role !== 'user') {
    throw new Error('history must begin with a user message')
  }
  const messages = []
  for (const entry of history) {
    const role = entry?.role
    const text = entry?.text
    if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string' || text.length === 0) {
      throw new Error('each history entry needs role "user"|"assistant" and non-empty text')
    }
    if (text.length > MAX_MESSAGE_CHARS) {
      throw new Error(`a history entry exceeds ${MAX_MESSAGE_CHARS} characters`)
    }
    if (role === 'user') {
      messages.push({ role: 'user', content: [{ type: 'text', text }] })
    } else {
      messages.push({
        id: randomUUID(),
        role: 'assistant',
        content: [{ type: 'text', text }],
        source: { kind: 'model', provider, model },
      })
    }
  }
  return messages
}

/** Reject browser requests that did not come from this app's own page. */
function sameOrigin(req, webServer) {
  const origin = req.headers.origin
  if (origin === undefined) return true
  let expected
  try {
    expected = webServer.getOrigin()
  } catch {
    return false
  }
  return origin === expected
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function sseWrite(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`)
}

export function apply(ctx) {
  const webServer = ctx.get('webServer')
  const llm = ctx.get('llm')
  const agentDefaultModel = ctx.get('agentDefaultModel')
  if (webServer === undefined || llm === undefined || agentDefaultModel === undefined) {
    throw new Error('dsh-quick-chat requires the webServer, llm, and agentDefaultModel services')
  }

  /** Best-effort default selection for catalog responses. */
  const defaultSelection = () => {
    try {
      const selection = agentDefaultModel.currentSelection()
      return {
        provider: selection.provider,
        model: selection.model,
        ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
      }
    } catch {
      return null
    }
  }

  ctx.effect(() => {
    let catalogCache = null

    /** GET the model catalog: providers with their models, plus the default. */
    const disposeCatalog = webServer.register({
      kind: 'exact',
      path: CATALOG_PATH,
      resource: async () => {
        if (catalogCache !== null && Date.now() - catalogCache.at < CATALOG_TTL_MS) {
          return Response.json(catalogCache.data)
        }
        let providers = []
        try {
          providers = llm.listProviders()
        } catch {
          providers = []
        }
        const settled = await Promise.allSettled(providers.map(async (provider) => ({
          id: provider.id,
          name: provider.name,
          models: (await llm.listModels(provider.id).catch(() => []))
            .map((model) => ({ id: model.id, name: model.name })),
        })))
        const data = {
          providers: settled
            .map((entry) => (entry.status === 'fulfilled' ? entry.value : null))
            .filter((entry) => entry !== null && entry.models.length > 0),
          default: defaultSelection(),
        }
        catalogCache = { at: Date.now(), data }
        return Response.json(data)
      },
    })

    /** POST the in-memory history, stream the answer back as SSE. */
    const disposeChat = webServer.register({
      kind: 'exact',
      path: CHAT_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') {
          res.writeHead(405, { allow: 'POST' })
          res.end()
          return
        }
        if (!sameOrigin(req, webServer)) {
          res.writeHead(403)
          res.end()
          return
        }
        let body
        try {
          body = JSON.parse(await readBody(req, MAX_BODY_CHARS))
        } catch (error) {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: `invalid request body: ${error instanceof Error ? error.message : String(error)}` }))
          return
        }

        // Route selection: an explicit pick from the panel, else the app's
        // default model selection. An explicit pick drops the default's
        // reasoning effort so the picked model's own defaults apply.
        const fallback = defaultSelection()
        if (fallback === null) {
          res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: 'no default model selection is configured' }))
          return
        }
        let provider = fallback.provider
        let model = fallback.model
        let reasoningEffort = fallback.reasoningEffort
        if (body?.provider !== undefined || body?.model !== undefined) {
          if (typeof body.provider !== 'string' || typeof body.model !== 'string'
            || body.provider.length === 0 || body.model.length === 0
            || body.provider.length > 200 || body.model.length > 200) {
            res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ error: 'provider and model must be non-empty strings' }))
            return
          }
          let known = true
          try {
            known = llm.listProviders().some((entry) => entry.id === body.provider)
          } catch {
            known = true
          }
          if (!known) {
            res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ error: `unknown provider: ${body.provider}` }))
            return
          }
          provider = body.provider
          model = body.model
          reasoningEffort = undefined
        }

        let requestMessages
        try {
          requestMessages = toRequestMessages(body?.messages, provider, model)
        } catch (error) {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
          return
        }

        // The abort controller owns cancellation from both directions: the
        // browser aborting its fetch closes the response, and the user's stop
        // button sends the same path.
        const controller = new AbortController()
        let heartbeat
        let settled = false
        const finish = () => {
          if (settled) return
          settled = true
          controller.abort()
          if (heartbeat !== undefined) clearInterval(heartbeat)
          if (!res.writableEnded) res.end()
        }
        res.on('close', finish)

        // Best-effort exact-route metadata for the context-window display.
        let modelInfoTimer
        let modelInfo
        try {
          modelInfo = await Promise.race([
            llm.resolveModelInfo(provider, model, controller.signal).catch(() => undefined),
            new Promise((resolve) => { modelInfoTimer = setTimeout(() => resolve(undefined), MODEL_INFO_TIMEOUT_MS) }),
          ])
        } catch {
          modelInfo = undefined
        } finally {
          if (modelInfoTimer !== undefined) clearTimeout(modelInfoTimer)
        }

        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        })
        sseWrite(res, {
          type: 'meta',
          provider,
          model,
          contextWindow: modelInfo?.context?.contextWindow ?? null,
        })
        heartbeat = setInterval(() => res.write(': keepalive\n\n'), 15_000)
        const startedAt = Date.now()

        try {
          const stream = llm.stream({
            provider,
            model,
            ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
            messages: requestMessages,
            system: SYSTEM_PROMPT,
            signal: controller.signal,
          })
          for await (const chunk of stream) {
            if (settled) break
            if (chunk.type === 'text-delta' && chunk.text) {
              sseWrite(res, { type: 'delta', text: chunk.text })
            } else if (chunk.type === 'reasoning-delta' && chunk.text) {
              sseWrite(res, { type: 'reasoning', text: chunk.text })
            } else if (chunk.type === 'usage') {
              sseWrite(res, { type: 'usage', usage: chunk.usage })
            } else if (chunk.type === 'finish') {
              if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') {
                sseWrite(res, { type: 'error', message: chunk.reason.failure?.message ?? chunk.reason.kind })
              }
            }
          }
          if (!settled) sseWrite(res, { type: 'done', elapsedMs: Date.now() - startedAt })
        } catch (error) {
          if (!settled) {
            sseWrite(res, { type: 'error', message: error instanceof Error ? error.message : String(error) })
          }
        } finally {
          finish()
        }
      },
    })

    return () => {
      disposeChat()
      disposeCatalog()
    }
  }, 'dsh-quick-chat: routes')
}
