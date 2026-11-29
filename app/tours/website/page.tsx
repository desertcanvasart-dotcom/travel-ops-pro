'use client'

// ============================================
// Products › Website tours — what the company website says, read nightly
// ============================================
// Phase 1 of the itinerary reader (operator, 2026-11-29): WATCH ONLY. Every
// tour on the website, as the nightly round last read it
// (/api/cron/website-tours), with what changed since — day by day, before and
// after. Nothing here changes a programme yet; that is phase 2.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ExternalLink, Globe, Loader2, RefreshCw, Check, AlertTriangle } from 'lucide-react'

interface TourRow {
  id: string
  code: string
  title: string | null
  pageUrl: string | null
  withdrawn: boolean
  listed: boolean
  days: number
  changedAt: string | null
  changeSeen: boolean
  readError: string | null
  problems: number
  lastReadAt: string | null
  firstSeenAt: string
}

interface Meal { mark: string; note: string | null }
interface Day {
  day: number
  overnightLabel: string
  lines: string[]
  sights: string[]
  meals: { breakfast: Meal; lunch: Meal; dinner: Meal }
}
interface Content { title: string | null; itinerary: { days: Day[]; hotels: { name: string; roomType: string | null }[]; notes: string[] } }
interface DayChange { day: number; kind: 'added' | 'removed' | 'changed'; fields: string[]; before: Day | null; after: Day | null }
interface TourDetail {
  id: string
  tour_code: string
  title: string | null
  page_url: string | null
  withdrawn: boolean
  content: Content | null
  previous_content: Content | null
  changed_at: string | null
  change_seen: boolean
  read_error: string | null
  problems: string[]
  last_read_at: string | null
  change: { structural: boolean; days: DayChange[]; hotelsChanged: boolean; notesChanged: boolean; titleChanged: boolean } | null
}

type Filter = 'all' | 'changed' | 'new' | 'withdrawn' | 'error'

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('ja-JP', { dateStyle: 'short', timeStyle: 'short' }) : '—')
const mealText = (m: Meal) =>
  m.mark === 'included' ? `○${m.note ? `（${m.note}）` : ''}` : m.mark === 'not_included' ? '×' : m.mark === 'in_flight' ? '機内' : m.mark === 'dish' ? (m.note ?? '') : '—'
const mealsLine = (d: Day) => `朝：${mealText(d.meals.breakfast)}　昼：${mealText(d.meals.lunch)}　夜：${mealText(d.meals.dinner)}`

export default function WebsiteToursPage() {
  const t = useTranslations('websiteTours')
  const [tours, setTours] = useState<TourRow[]>([])
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [detail, setDetail] = useState<TourDetail | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/website-tours')
      const j = await res.json()
      if (j.pending) { setPending(true); return }
      if (!res.ok || !j.success) throw new Error(j.error)
      setTours(j.tours)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('loadFailed'))
    } finally {
      setLoading(false)
    }
  }, [t])
  useEffect(() => { load() }, [load])

  const openTour = useCallback(async (id: string) => {
    setSelected(id)
    setDetail(null)
    const res = await fetch(`/api/website-tours/${id}`)
    const j = await res.json()
    if (j.success) setDetail(j.tour)
  }, [])

  const isNew = (r: TourRow) => !r.changedAt && Date.now() - new Date(r.firstSeenAt).getTime() < 7 * 86400_000 && tours.some(x => x.firstSeenAt !== r.firstSeenAt)
  const counts = useMemo(() => ({
    all: tours.length,
    changed: tours.filter(r => r.changedAt && !r.changeSeen).length,
    new: tours.filter(isNew).length,
    withdrawn: tours.filter(r => r.withdrawn || !r.listed).length,
    error: tours.filter(r => r.readError || r.problems > 0).length,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [tours])
  const shown = tours.filter(r =>
    filter === 'all' ? true
      : filter === 'changed' ? r.changedAt && !r.changeSeen
      : filter === 'new' ? isNew(r)
      : filter === 'withdrawn' ? r.withdrawn || !r.listed
      : r.readError || r.problems > 0)

  const markSeen = async () => {
    if (!detail) return
    setBusy(true)
    await fetch(`/api/website-tours/${detail.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ change_seen: true }) })
    setBusy(false)
    await load()
    await openTour(detail.id)
  }
  const readNow = async () => {
    if (!detail) return
    setBusy(true)
    const res = await fetch(`/api/website-tours/${detail.id}/refresh`, { method: 'POST' })
    const j = await res.json().catch(() => ({}))
    setBusy(false)
    if (!j.success) setError(j.error ?? t('refreshFailed'))
    await load()
    await openTour(detail.id)
  }

  const status = (r: TourRow) => {
    if (r.readError) return <span className="px-2 py-0.5 text-xs rounded bg-red-50 text-red-700">{t('statusError')}</span>
    if (r.withdrawn || !r.listed) return <span className="px-2 py-0.5 text-xs rounded bg-gray-100 text-gray-600">{t('statusWithdrawn')}</span>
    if (r.changedAt && !r.changeSeen) return <span className="px-2 py-0.5 text-xs rounded bg-amber-50 text-amber-800">{t('statusChanged')}</span>
    if (isNew(r)) return <span className="px-2 py-0.5 text-xs rounded bg-blue-50 text-blue-700">{t('statusNew')}</span>
    return <span className="px-2 py-0.5 text-xs rounded bg-green-50 text-green-700">{t('statusOk')}</span>
  }

  return (
    <div className="p-4 md:p-6 max-w-7xl space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-[#647C47]/10 flex items-center justify-center shrink-0"><Globe className="w-5 h-5 text-[#647C47]" /></div>
        <div>
          <h1 className="text-xl font-semibold text-gray-900">{t('title')}</h1>
          <p className="text-sm text-gray-600">{t('subtitle')}</p>
        </div>
      </div>

      {pending && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">{t('pending')}</p>}
      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{error}</p>}
      {loading && <p className="text-sm text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />{t('loading')}</p>}
      {!loading && !pending && tours.length === 0 && <p className="text-sm text-gray-500 bg-white border border-gray-200 rounded-lg p-4">{t('empty')}</p>}

      {tours.length > 0 && (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-4 items-start">
          <div className="bg-white rounded-xl border border-gray-200">
            <div className="flex flex-wrap gap-1 p-3 border-b border-gray-100">
              {(['all', 'changed', 'new', 'withdrawn', 'error'] as Filter[]).map(f => (
                <button key={f} type="button" onClick={() => setFilter(f)}
                  className={`px-3 py-1 text-xs rounded-full border ${filter === f ? 'bg-[#647C47] text-white border-[#647C47]' : 'bg-white text-gray-600 border-gray-200 hover:border-[#647C47]'}`}>
                  {t(`filter_${f}`)} ({counts[f]})
                </button>
              ))}
            </div>
            <ul className="divide-y divide-gray-100 max-h-[70vh] overflow-y-auto">
              {shown.map(r => (
                <li key={r.id}>
                  <button type="button" onClick={() => openTour(r.id)} className={`w-full text-left px-4 py-3 hover:bg-gray-50 ${selected === r.id ? 'bg-[#647C47]/5' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-gray-900">{r.code}</span>
                      {status(r)}
                    </div>
                    <p className="text-xs text-gray-600 mt-1 line-clamp-2">{r.title}</p>
                    <p className="text-[11px] text-gray-400 mt-1">{t('daysCount', { n: r.days })} · {t('lastRead', { when: fmt(r.lastReadAt) })}</p>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-4 min-h-[200px]">
            {!selected && <p className="text-sm text-gray-500">{t('pick')}</p>}
            {selected && !detail && <p className="text-sm text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />{t('loading')}</p>}
            {detail && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold">{detail.tour_code}</p>
                    <p className="text-sm text-gray-800">{detail.title}</p>
                    <p className="text-xs text-gray-500 mt-1">{t('lastRead', { when: fmt(detail.last_read_at) })}</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {detail.page_url && (
                      <a href={detail.page_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-gray-300 rounded-lg hover:bg-gray-50">
                        <ExternalLink className="w-3.5 h-3.5" />{t('openPage')}
                      </a>
                    )}
                    <button type="button" onClick={readNow} disabled={busy} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50">
                      <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />{t('readNow')}
                    </button>
                  </div>
                </div>

                {detail.read_error && <p className="text-sm text-red-700 bg-red-50 rounded-lg p-3">{t('readError', { error: detail.read_error })}</p>}
                {detail.problems?.length > 0 && (
                  <ul className="text-xs text-amber-800 bg-amber-50 rounded-lg p-3 space-y-1">
                    {detail.problems.map((p, i) => <li key={i} className="flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />{p}</li>)}
                  </ul>
                )}

                {detail.change && detail.changed_at && (
                  <div className={`rounded-lg border p-3 space-y-3 ${detail.change_seen ? 'border-gray-200' : 'border-amber-300 bg-amber-50/40'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-gray-900">
                        {t('changedOn', { when: fmt(detail.changed_at) })}
                        {detail.change.structural && <span className="ml-2 px-2 py-0.5 text-xs rounded bg-red-50 text-red-700">{t('structural')}</span>}
                      </p>
                      {!detail.change_seen && (
                        <button type="button" onClick={markSeen} disabled={busy} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs text-white bg-[#647C47] rounded-lg hover:bg-[#4a5c35] disabled:opacity-50">
                          <Check className="w-3.5 h-3.5" />{t('markSeen')}
                        </button>
                      )}
                    </div>
                    {detail.change.titleChanged && <p className="text-xs text-gray-700">{t('titleChanged')}</p>}
                    {detail.change.hotelsChanged && <p className="text-xs text-gray-700">{t('hotelsChanged')}</p>}
                    {detail.change.notesChanged && <p className="text-xs text-gray-700">{t('notesChanged')}</p>}
                    {detail.change.days.map(c => (
                      <div key={`${c.kind}-${c.day}`} className="border-t border-gray-200 pt-2">
                        <p className="text-xs font-semibold text-gray-800 mb-1">
                          {t('dayN', { n: c.day })} — {t(`kind_${c.kind}`)}{c.fields.length > 0 && `: ${c.fields.map(f => t(`field_${f}`)).join('、')}`}
                        </p>
                        <div className="grid sm:grid-cols-2 gap-2 text-xs">
                          <DayBox label={t('before')} day={c.before} other={c.after} tone="before" />
                          <DayBox label={t('after')} day={c.after} other={c.before} tone="after" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {detail.content && (
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-gray-900">{t('asOnWebsite')}</p>
                    {detail.content.itinerary.days.map(d => (
                      <div key={d.day} className="border border-gray-100 rounded-lg p-2.5 text-xs">
                        <p className="font-semibold text-gray-800">{t('dayN', { n: d.day })}　{t('overnight')}：{d.overnightLabel || '—'}</p>
                        <ul className="mt-1 text-gray-700 space-y-0.5">{d.lines.map((l, i) => <li key={i} className={l.startsWith('◎') ? 'font-medium' : ''}>{l}</li>)}</ul>
                        <p className="mt-1 text-gray-500">{mealsLine(d)}</p>
                      </div>
                    ))}
                    {detail.content.itinerary.hotels.length > 0 && (
                      <p className="text-xs text-gray-600">{t('hotels')}：{detail.content.itinerary.hotels.map(h => h.name).join(' / ')}</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** One side of a day's before → after: lines the other side lacks are marked. */
function DayBox({ label, day, other, tone }: { label: string; day: Day | null; other: Day | null; tone: 'before' | 'after' }) {
  const otherLines = new Set(other?.lines ?? [])
  const mark = tone === 'before' ? 'bg-red-50 text-red-800 line-through decoration-red-300' : 'bg-green-50 text-green-800'
  return (
    <div className={`rounded border p-2 ${tone === 'before' ? 'border-red-100' : 'border-green-100'}`}>
      <p className="text-[11px] uppercase tracking-wide text-gray-500 mb-1">{label}</p>
      {!day ? <p className="text-gray-400">—</p> : (
        <>
          <p className={`font-medium ${other && other.overnightLabel !== day.overnightLabel ? mark : 'text-gray-800'}`}>宿泊地：{day.overnightLabel || '—'}</p>
          <ul className="mt-1 space-y-0.5">{day.lines.map((l, i) => <li key={i} className={otherLines.has(l) ? 'text-gray-600' : mark}>{l}</li>)}</ul>
          <p className={`mt-1 ${other && mealsLine(other) !== mealsLine(day) ? mark : 'text-gray-500'}`}>{mealsLine(day)}</p>
        </>
      )}
    </div>
  )
}
