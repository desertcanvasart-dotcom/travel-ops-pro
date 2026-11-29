// ============================================
// The MCP connector's tools — READ ONLY
// ============================================
// What a connected assistant may ask the system (owner, 2026-11-29: "start
// with read only"). Every tool reads, inside the connected person's company
// only (org_id on every query), and never returns passport numbers, medical
// notes or insurance health answers. Nothing here writes, changes or sends.
//
// Each tool: a name, a description the assistant reads to choose it, a JSON
// Schema for its arguments, and a handler returning plain data.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { McpCaller } from '@/lib/mcp/store'

export interface ToolContext { db: SupabaseClient; caller: McpCaller }

export interface ToolResult {
  data: unknown
  /** What the activity log names as the record read, if one. */
  record?: string
}

interface Tool {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  run: (args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolResult>
}

export class ToolInputError extends Error {}

const str = (v: unknown, max = 100): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const date = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const limit = (v: unknown, dflt: number, max: number) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), max) : dflt
}
/** Free text safe inside a PostgREST or() filter: letters, digits, spaces and
 *  - _ . @ only (no commas, brackets or wildcards). */
const searchText = (v: unknown): string | null => {
  const s = str(v, 60)?.replace(/[^\p{L}\p{N}\s\-_.@]/gu, '').trim()
  return s ? s : null
}
const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

const TOOLS: Tool[] = [
  {
    name: 'whoami',
    title: 'Who am I connected as',
    description: 'The person, company, role and access level this connection uses. Use it first to check the connection works.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_a, { db, caller }) {
      const [{ data: org }, { data: me }] = await Promise.all([
        db.from('organizations').select('name').eq('id', caller.orgId).maybeSingle(),
        db.from('user_profiles').select('email, full_name').eq('id', caller.userId).maybeSingle(),
      ])
      return { data: { company: org?.name ?? null, person: me?.full_name ?? null, email: me?.email ?? null, role: caller.role, access: caller.scope, today_japan: today() } }
    },
  },
  {
    name: 'search_bookings',
    title: 'Search bookings',
    description: 'Find bookings by booking code, client name or trip name, and/or by status and travel dates. Returns a short list; use get_booking for one booking in full.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Part of a booking code, client name or trip name.' },
        status: { type: 'string', description: 'Booking status, e.g. confirmed, pending, cancelled.' },
        from_date: { type: 'string', description: 'Trips starting on or after this date (YYYY-MM-DD).' },
        to_date: { type: 'string', description: 'Trips starting on or before this date (YYYY-MM-DD).' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'At most this many (default 20).' },
      },
      additionalProperties: false,
    },
    async run(a, { db, caller }) {
      let q = db.from('bookings')
        .select('booking_code, trip_name, client_name, start_date, end_date, num_adults, num_children, status, status_override, payment_status, total_cost, balance_due, currency')
        .eq('org_id', caller.orgId)
      const text = searchText(a.query)
      if (text) q = q.or(`booking_code.ilike.%${text}%,client_name.ilike.%${text}%,trip_name.ilike.%${text}%`)
      const status = str(a.status, 30)
      if (status) q = q.eq('status', status)
      const from = date(a.from_date); if (from) q = q.gte('start_date', from)
      const to = date(a.to_date); if (to) q = q.lte('start_date', to)
      const rows = check(await q.order('start_date', { ascending: false }).limit(limit(a.limit, 20, 50))) as Array<Record<string, unknown>>
      return {
        data: rows.map(r => ({
          booking_code: r.booking_code, trip: r.trip_name, client: r.client_name, start: r.start_date, end: r.end_date,
          adults: r.num_adults, children: r.num_children, status: r.status_override ?? r.status, payment: r.payment_status,
          total: r.total_cost, balance_due: r.balance_due, currency: r.currency,
        })),
      }
    },
  },
  {
    name: 'get_booking',
    title: 'Read one booking',
    description: 'One booking in full: client, dates, status, money, travellers (names, birth dates, passport status — never passport numbers), payments, and the trip day by day.',
    inputSchema: {
      type: 'object',
      properties: { booking_code: { type: 'string', description: 'The booking code, exactly as shown in the system.' } },
      required: ['booking_code'],
      additionalProperties: false,
    },
    async run(a, { db, caller }) {
      const code = str(a.booking_code, 60)
      if (!code) throw new ToolInputError('booking_code is required.')
      const b = check(await db.from('bookings')
        .select('id, booking_code, itinerary_id, quote_id, trip_name, client_name, client_email, client_phone, start_date, end_date, num_adults, num_children, tier, status, status_override, payment_status, total_cost, extras_total, deposit_amount, deposit_paid, deposit_paid_date, balance_due, balance_due_date, payment_deadline, currency, partner_name, special_requests, operational_notes, emergency_contact, emergency_phone, cancelled_at, cancellation_reason, created_at')
        .eq('org_id', caller.orgId).eq('booking_code', code).maybeSingle()) as Record<string, unknown> | null
      if (!b) return { data: { found: false, booking_code: code } }
      const [passengers, payments, days, quote] = await Promise.all([
        db.from('booking_passengers')
          .select('full_name, family_name_kanji, given_name_kanji, family_name_kana, given_name_kana, passenger_type, is_lead_passenger, gender, date_of_birth, nationality, passport_status, passport_expiry, room_type, meal_preference, email, phone, special_requests')
          .eq('booking_id', b.id as string).eq('org_id', caller.orgId),
        db.from('booking_payments').select('payment_type, amount, currency, payment_method, payment_date, notes').eq('booking_id', b.id as string),
        b.itinerary_id
          ? db.from('itinerary_days').select('day_number, date, city, overnight_city, title, attractions').eq('itinerary_id', b.itinerary_id as string).order('day_number')
          : Promise.resolve({ data: [], error: null }),
        b.quote_id
          ? db.from('tour_quotes').select('quote_number').eq('id', b.quote_id as string).eq('org_id', caller.orgId).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ])
      const { id: _id, itinerary_id: _it, quote_id: _q, status_override, ...rest } = b
      void _id; void _it; void _q
      return {
        record: code,
        data: {
          ...rest,
          status: status_override ?? b.status,
          quote_number: (quote.data as { quote_number?: string } | null)?.quote_number ?? null,
          travellers: passengers.data ?? [],
          payments: payments.data ?? [],
          days: days.data ?? [],
        },
      }
    },
  },
  {
    name: 'list_departures',
    title: 'Departures and seats',
    description: 'Scheduled group departures with seats sold and seats left, by date range and/or tour code. Default: from today, the next 90 days.',
    inputSchema: {
      type: 'object',
      properties: {
        from_date: { type: 'string', description: 'YYYY-MM-DD (default today, Japan time).' },
        to_date: { type: 'string', description: 'YYYY-MM-DD (default 90 days after from_date).' },
        tour_code: { type: 'string', description: 'Only this tour code.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'At most this many (default 50).' },
      },
      additionalProperties: false,
    },
    async run(a, { db, caller }) {
      const from = date(a.from_date) ?? today()
      const to = date(a.to_date) ?? new Date(new Date(from).getTime() + 90 * 86400_000).toISOString().slice(0, 10)
      let q = db.from('tour_departures')
        .select('tour_code, tour_name, start_date, end_date, status, max_pax, booked_pax, min_pax, is_guaranteed, total_pp, price_currency, currency')
        .eq('org_id', caller.orgId).gte('start_date', from).lte('start_date', to)
      const code = str(a.tour_code, 40); if (code) q = q.eq('tour_code', code)
      const rows = check(await q.order('start_date').limit(limit(a.limit, 50, 100))) as Array<Record<string, unknown>>
      return {
        data: rows.map(r => ({
          ...r,
          seats_left: typeof r.max_pax === 'number' && typeof r.booked_pax === 'number' ? Math.max(0, (r.max_pax as number) - (r.booked_pax as number)) : null,
        })),
      }
    },
  },
  {
    name: 'search_clients',
    title: 'Search clients',
    description: 'Find clients by name, email, phone or client code.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Part of a name, email, phone or client code.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'At most this many (default 20).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async run(a, { db, caller }) {
      const text = searchText(a.query)
      if (!text) throw new ToolInputError('query is required.')
      const rows = check(await db.from('clients')
        .select('client_code, first_name, last_name, email, phone, nationality, preferred_language, status, vip_status, total_bookings_count, last_contacted_at')
        .eq('org_id', caller.orgId)
        .or(`first_name.ilike.%${text}%,last_name.ilike.%${text}%,email.ilike.%${text}%,phone.ilike.%${text}%,client_code.ilike.%${text}%`)
        .order('last_contacted_at', { ascending: false, nullsFirst: false })
        .limit(limit(a.limit, 20, 50)))
      return { data: rows }
    },
  },
  {
    name: 'get_quote',
    title: 'Read one quote',
    description: 'One quote by its number: client, trip, travel date, party, price and status.',
    inputSchema: {
      type: 'object',
      properties: { quote_number: { type: 'string', description: 'The quote number, exactly as shown in the system.' } },
      required: ['quote_number'],
      additionalProperties: false,
    },
    async run(a, { db, caller }) {
      const n = str(a.quote_number, 60)
      if (!n) throw new ToolInputError('quote_number is required.')
      const q = check(await db.from('tour_quotes')
        .select('quote_number, client_name, client_email, client_nationality, trip_name, travel_date, num_adults, num_children, selling_price, price_per_person, single_supplement, currency, status, valid_until, season_name, notes, created_at, converted_at')
        .eq('org_id', caller.orgId).eq('quote_number', n).maybeSingle())
      return q ? { record: n, data: q } : { data: { found: false, quote_number: n } }
    },
  },
  {
    name: 'list_tasks',
    title: 'Tasks',
    description: 'Open tasks (or by status), soonest due first, with who they are assigned to.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'e.g. todo, in_progress, done. Default: everything not done.' },
        due_before: { type: 'string', description: 'Only tasks due on or before this date (YYYY-MM-DD).' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'At most this many (default 30).' },
      },
      additionalProperties: false,
    },
    async run(a, { db, caller }) {
      let q = db.from('tasks').select('title, description, due_date, priority, status, assigned_to, linked_type').eq('org_id', caller.orgId).eq('archived', false)
      const status = str(a.status, 30)
      q = status ? q.eq('status', status) : q.neq('status', 'done')
      const due = date(a.due_before); if (due) q = q.lte('due_date', due)
      const rows = check(await q.order('due_date', { ascending: true, nullsFirst: false }).limit(limit(a.limit, 30, 100))) as Array<Record<string, unknown>>
      const ids = [...new Set(rows.map(r => r.assigned_to).filter(Boolean))] as string[]
      const { data: people } = ids.length ? await db.from('user_profiles').select('id, full_name, email').in('id', ids) : { data: [] }
      const name = new Map((people ?? []).map((p: { id: string; full_name: string | null; email: string | null }) => [p.id, p.full_name || p.email]))
      return { data: rows.map(({ assigned_to, ...r }) => ({ ...r, assigned_to: assigned_to ? name.get(assigned_to as string) ?? null : null })) }
    },
  },
]

/** The tools as tools/list shows them. Every one is read-only. */
export function listTools() {
  return TOOLS.map(t => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }))
}

export function findTool(name: unknown): Tool | null {
  return typeof name === 'string' ? TOOLS.find(t => t.name === name) ?? null : null
}
