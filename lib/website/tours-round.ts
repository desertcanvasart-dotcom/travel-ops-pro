// ============================================
// The daily round: read every tour on the company website, note what changed
// ============================================
// Phase 1 of the itinerary reader — WATCH ONLY (operator, 2026-11-29). Each
// night the website's tour list is read, then every tour page, ONE AT A TIME
// and a few seconds apart (the website's host asked for exactly that,
// 2026-11-06), and what each page says is kept in website_tours. A change is
// decided by the content itself (itineraryHash) — the page's 最終更新 date
// misses edits to shared information. Tours are keyed by CODE: a page number
// can change when the website re-registers its tours.
//
// Nothing here writes a programme (tour_templates). A page that cannot be
// read keeps its last good copy. A tour that drops off the list is checked
// once: its page may say it is withdrawn.

import { parseTourPage, websitePageUrl } from '@/lib/intake/website-page'
import { diffItinerary, itineraryHash, parseTourItinerary, type ItineraryChange, type WebsiteItinerary } from '@/lib/website/tour-itinerary'

export interface StoredContent {
  title: string | null
  itinerary: Pick<WebsiteItinerary, 'days' | 'hotels' | 'notes'>
}

export interface WebsiteTourRow {
  id: string
  tour_code: string
  page_id: string | null
  page_url: string | null
  title: string | null
  withdrawn: boolean
  listed: boolean
  content: StoredContent | null
  content_hash: string | null
}

export interface PageRead {
  pageId: string
  url: string
  code: string | null
  title: string | null
  withdrawn: boolean
  itinerary: WebsiteItinerary
}

export type Outcome = 'new' | 'unchanged' | 'changed' | 'unreadable'

export interface PlannedWrite {
  outcome: Outcome
  /** Insert (no existing row) or update. */
  insert: boolean
  patch: Record<string, unknown>
  change?: ItineraryChange
}

/**
 * What to store for one page read, given what was stored before. Pure.
 *
 * A page with no day-by-day at all (a redesign, a broken page) is UNREADABLE:
 * the last good content stays and the error is recorded — a programme is
 * never emptied because a page could not be read.
 */
export function planWrite(existing: WebsiteTourRow | null, read: PageRead, nowIso: string): PlannedWrite {
  const base = {
    page_id: read.pageId,
    page_url: read.url,
    withdrawn: read.withdrawn,
    listed: true,
    last_read_at: nowIso,
    updated_at: nowIso,
  }
  if (read.itinerary.days.length === 0 && !read.withdrawn) {
    return {
      outcome: 'unreadable',
      insert: !existing,
      patch: {
        ...base,
        ...(existing ? {} : { tour_code: read.code, title: read.title }),
        read_error: read.itinerary.problems[0] ?? 'No day-by-day schedule on the page.',
        read_failed_at: nowIso,
        problems: read.itinerary.problems,
      },
    }
  }
  const content: StoredContent = {
    title: read.title,
    itinerary: { days: read.itinerary.days, hotels: read.itinerary.hotels, notes: read.itinerary.notes },
  }
  const hash = itineraryHash(content.itinerary, content.title)
  const common = { ...base, title: read.title, problems: read.itinerary.problems, read_error: null, read_failed_at: null }
  if (!existing) {
    return { outcome: 'new', insert: true, patch: { ...common, tour_code: read.code, content, content_hash: hash, change_seen: true } }
  }
  if (existing.content_hash === hash) {
    return { outcome: 'unchanged', insert: false, patch: common }
  }
  // A withdrawn page usually loses its schedule: keep the last real content.
  if (read.withdrawn && read.itinerary.days.length === 0) {
    return { outcome: 'unchanged', insert: false, patch: common }
  }
  return {
    outcome: 'changed',
    insert: false,
    patch: {
      ...common,
      previous_content: existing.content,
      content,
      content_hash: hash,
      changed_at: nowIso,
      change_seen: false,
    },
    change: diffItinerary(existing.content, content),
  }
}

// ---------- reading the website ----------

export interface RoundIO {
  origin: string
  fetchImpl?: typeof fetch
  /** Pause between two requests to the website (default 5 s). */
  sleep?: (ms: number) => Promise<void>
  gapMs?: number
}

const UA = 'Mozilla/5.0 (compatible; itinerary reader; one page at a time)'
const MAX_BYTES = 3 * 1024 * 1024

async function getHtml(url: string, io: RoundIO): Promise<string | null> {
  try {
    const res = await (io.fetchImpl ?? fetch)(url, {
      headers: { 'User-Agent': UA },
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
    })
    if (!res.ok) return null
    const html = await res.text()
    return html.length > MAX_BYTES ? null : html
  } catch {
    return null
  }
}

const pause = (io: RoundIO) => (io.sleep ?? (ms => new Promise(r => setTimeout(r, ms))))(io.gapMs ?? 5000)

/** Every tour page id on the website's list (sch.php, ten to a page). An
 *  out-of-range list page shows page 1 again, so the count decides how many
 *  pages to read, and a page with nothing new ends the walk. */
export async function listTourPageIds(io: RoundIO): Promise<string[] | null> {
  const ids: string[] = []
  const first = await getHtml(`${io.origin}/sch.php?p=0`, io)
  if (!first) return null
  const total = Number(first.match(/(\d+)\s*件/)?.[1] ?? NaN)
  const pages = Number.isFinite(total) && total > 0 ? Math.min(Math.ceil(total / 10), 100) : 1
  const take = (html: string) => {
    let added = 0
    for (const m of html.matchAll(/detail\.php\?id=(\d{1,10})/g)) {
      if (!ids.includes(m[1])) { ids.push(m[1]); added++ }
    }
    return added
  }
  take(first)
  for (let p = 1; p < pages; p++) {
    await pause(io)
    const html = await getHtml(`${io.origin}/sch.php?p=${p}`, io)
    if (!html || take(html) === 0) break
  }
  return ids
}

/** One tour page, read and parsed — null when the website did not answer. */
export async function readTourPage(pageId: string, io: RoundIO): Promise<PageRead | null> {
  const url = websitePageUrl(io.origin, 'tour', pageId)
  const html = await getHtml(url, io)
  if (!html) return null
  const page = parseTourPage(html, pageId, url)
  return { pageId, url, code: page.code, title: page.title, withdrawn: page.withdrawn, itinerary: parseTourItinerary(html) }
}

// ---------- the round ----------

export interface RoundSummary {
  listed: number
  read: number
  new: number
  changed: number
  structural: number
  unreadable: number
  withdrawn: number
  /** Pages the website did not answer for. */
  failed: number
  firstRound: boolean
  /** Codes, for the managers' notice. */
  changedCodes: string[]
  newCodes: string[]
  withdrawnCodes: string[]
  unreadableCodes: string[]
}

/** The database the round needs — service role, one company. */
export interface RoundStore {
  load(): Promise<WebsiteTourRow[]>
  insert(row: Record<string, unknown>): Promise<void>
  update(id: string, patch: Record<string, unknown>): Promise<void>
}

export async function runRound(store: RoundStore, io: RoundIO, now: () => Date = () => new Date()): Promise<RoundSummary | null> {
  const ids = await listTourPageIds(io)
  if (!ids) return null
  const rows = await store.load()
  const byCode = new Map(rows.map(r => [r.tour_code, r]))
  const byPage = new Map(rows.filter(r => r.page_id).map(r => [r.page_id as string, r]))
  const summary: RoundSummary = {
    listed: ids.length, read: 0, new: 0, changed: 0, structural: 0, unreadable: 0, withdrawn: 0, failed: 0,
    firstRound: rows.length === 0, changedCodes: [], newCodes: [], withdrawnCodes: [], unreadableCodes: [],
  }
  const seen = new Set<string>()

  for (const pageId of ids) {
    await pause(io)
    const read = await readTourPage(pageId, io)
    if (!read) {
      summary.failed++
      const known = byPage.get(pageId)
      if (known) await store.update(known.id, { read_error: 'The website did not answer.', read_failed_at: now().toISOString(), updated_at: now().toISOString() })
      continue
    }
    summary.read++
    const code = read.code ?? byPage.get(pageId)?.tour_code ?? null
    if (!code) {
      summary.unreadable++
      summary.unreadableCodes.push(`page ${pageId}`)
      continue
    }
    if (seen.has(code)) continue // two pages, one code: the first one listed wins
    seen.add(code)
    const existing = byCode.get(code) ?? null
    const plan = planWrite(existing, { ...read, code }, now().toISOString())
    if (plan.insert) await store.insert({ ...plan.patch, tour_code: code })
    else if (existing) await store.update(existing.id, plan.patch)
    if (read.withdrawn && !existing?.withdrawn) { summary.withdrawn++; summary.withdrawnCodes.push(code) }
    if (plan.outcome === 'new') { summary.new++; summary.newCodes.push(code) }
    if (plan.outcome === 'changed') {
      summary.changed++
      summary.changedCodes.push(code)
      if (plan.change?.structural) summary.structural++
    }
    if (plan.outcome === 'unreadable') { summary.unreadable++; summary.unreadableCodes.push(code) }
  }

  // Tours that dropped off the list: look once at their page — it may say
  // the tour is withdrawn (the website keeps the address and says so).
  for (const row of rows) {
    if (seen.has(row.tour_code) || !row.listed) continue
    let withdrawn = row.withdrawn
    if (row.page_id) {
      await pause(io)
      const read = await readTourPage(row.page_id, io)
      if (read?.withdrawn) withdrawn = true
    }
    await store.update(row.id, { listed: false, withdrawn, updated_at: now().toISOString() })
    if (withdrawn && !row.withdrawn) { summary.withdrawn++; summary.withdrawnCodes.push(row.tour_code) }
  }
  return summary
}

/** The managers' one notice for the round, or null when there is nothing to say. */
export function roundNotice(s: RoundSummary): { title: string; message: string } | null {
  if (s.firstRound) {
    return {
      title: 'Website tours: first reading done',
      message: `${s.new} tours read from the website and registered.${s.unreadable ? ` ${s.unreadable} could not be read.` : ''}`,
    }
  }
  const parts: string[] = []
  const list = (codes: string[]) => codes.slice(0, 8).join(', ') + (codes.length > 8 ? ` and ${codes.length - 8} more` : '')
  if (s.changed) parts.push(`${s.changed} changed (${list(s.changedCodes)})${s.structural ? `, ${s.structural} with days or overnights changed` : ''}`)
  if (s.new) parts.push(`${s.new} new (${list(s.newCodes)})`)
  if (s.withdrawn) parts.push(`${s.withdrawn} withdrawn (${list(s.withdrawnCodes)})`)
  if (s.unreadable) parts.push(`${s.unreadable} could not be read (${list(s.unreadableCodes)})`)
  if (!parts.length) return null
  return { title: 'Website tours changed', message: `Tonight's reading of the website: ${parts.join('; ')}.` }
}
