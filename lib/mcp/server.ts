// ============================================
// The MCP endpoint's JSON-RPC — a stateless, tools-only server
// ============================================
// MCP 2025-06-18 over Streamable HTTP, answered one POST at a time with a
// single JSON response (no SSE, no session). Methods: initialize, ping,
// tools/list, tools/call; notifications are acknowledged (202). Tool failures
// come back as a result with isError, protocol faults as JSON-RPC errors.

import { findTool, listTools, ToolInputError, type ToolContext, type ToolResult } from '@/lib/mcp/tools'

export const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26'] as const
export const SERVER_INFO = { name: 'travel-ops-mcp', title: 'Travel operations (read only)', version: '1.0.0' }

export interface JsonRpcMessage { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }

type Reply = { status: 200; body: unknown } | { status: 202 }

const ok = (id: JsonRpcMessage['id'], result: unknown): Reply => ({ status: 200, body: { jsonrpc: '2.0', id, result } })
const fail = (id: JsonRpcMessage['id'], code: number, message: string): Reply => ({ status: 200, body: { jsonrpc: '2.0', id: id ?? null, error: { code, message } } })

/** Called after a tool ran (or failed), for the activity log. */
export type OnToolCall = (name: string, args: Record<string, unknown>, outcome: { ok: boolean; record?: string; error?: string }) => Promise<void>

export async function handleMessage(msg: JsonRpcMessage, ctx: ToolContext, onToolCall: OnToolCall): Promise<Reply> {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(msg?.id ?? null, -32600, 'Invalid Request')
  // A notification (no id) — e.g. notifications/initialized — needs no answer.
  if (msg.id === undefined || msg.id === null) return { status: 202 }

  switch (msg.method) {
    case 'initialize': {
      const asked = typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : ''
      const protocolVersion = (SUPPORTED_VERSIONS as readonly string[]).includes(asked) ? asked : SUPPORTED_VERSIONS[0]
      return ok(msg.id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: 'Read-only access to this company\'s travel operations: bookings, travellers, payments, trip days, departures and seats, quotes, clients and tasks. Nothing can be changed or sent. Dates are YYYY-MM-DD; money is in the currency each record states.',
      })
    }
    case 'ping':
      return ok(msg.id, {})
    case 'tools/list':
      return ok(msg.id, { tools: listTools() })
    case 'tools/call': {
      const tool = findTool(msg.params?.name)
      if (!tool) return fail(msg.id, -32602, `Unknown tool: ${String(msg.params?.name ?? '')}`)
      const args = (msg.params?.arguments && typeof msg.params.arguments === 'object' ? msg.params.arguments : {}) as Record<string, unknown>
      let result: ToolResult
      try {
        result = await tool.run(args, ctx)
      } catch (e) {
        const message = e instanceof ToolInputError ? e.message : 'The system could not answer that just now.'
        if (!(e instanceof ToolInputError)) console.error(`[mcp] ${tool.name} failed:`, e instanceof Error ? e.message : e)
        await onToolCall(tool.name, args, { ok: false, error: message })
        return ok(msg.id, { content: [{ type: 'text', text: message }], isError: true })
      }
      await onToolCall(tool.name, args, { ok: true, record: result.record })
      return ok(msg.id, {
        content: [{ type: 'text', text: JSON.stringify(result.data, null, 2) }],
        structuredContent: Array.isArray(result.data) ? { items: result.data } : (result.data as Record<string, unknown>),
        isError: false,
      })
    }
    default:
      return fail(msg.id, -32601, `Method not found: ${msg.method}`)
  }
}
