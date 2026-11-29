import { describe, it, expect } from 'vitest'
import { TOUR_PAGE_5_DAYS } from '../fixtures/website-tour-schedule'
import { parseTourItinerary, mealFromText, resolveOvernight, diffItinerary, itineraryHash } from '@/lib/website/tour-itinerary'
import { planWrite, runRound, roundNotice, type PageRead, type RoundStore, type WebsiteTourRow } from '@/lib/website/tours-round'

// The itinerary reader, phase 1 — WATCH ONLY (operator, 2026-11-29): the
// company website is where a tour's programme is written; a nightly round
// reads every tour page one at a time and notes what changed. Nothing is
// written into a programme.

describe('parseTourItinerary — a real page', () => {
  const it5 = parseTourItinerary(TOUR_PAGE_5_DAYS)

  it('reads every day, in order, with no problems', () => {
    expect(it5.problems).toEqual([])
    expect(it5.days.map(d => d.day)).toEqual([1, 2, 3, 4, 5])
  })

  it('reads where each night is spent, including nights in the air and the last day with none', () => {
    expect(it5.days.map(d => [d.overnightLabel, d.overnightKind, d.overnightCity])).toEqual([
      ['機中泊', 'flight', null],
      ['カイロ', 'hotel', 'Cairo'],
      ['ルクソール', 'hotel', 'Luxor'],
      ['機中泊', 'flight', null],
      ['', 'none', null],
    ])
  })

  it('reads the ◎ sights and keeps every line of the day (meals apart)', () => {
    const day3 = it5.days[2]
    expect(day3.sights).toEqual(['王家の谷（ツタンカーメン王墓＋当日おすすめの王墓3か所入場）', 'ハトシェプスト女王葬祭殿', 'メムノンの巨像', 'カルナック神殿', 'ルクソール神殿'])
    expect(day3.lines[0]).toBe('【早朝または午前】国内線で空路 ルクソールへ')
    expect(day3.lines.some(l => l.includes('朝：'))).toBe(false)
  })

  it('reads the meal marks, a ○ with a note, and meals in the air', () => {
    expect(it5.days[1].meals).toEqual({
      breakfast: { mark: 'in_flight', note: null },
      lunch: { mark: 'included', note: '軽食（スナック）' },
      dinner: { mark: 'included', note: null },
    })
    expect(it5.days[4].meals.lunch).toEqual({ mark: 'not_included', note: null })
  })

  it('reads the planned hotels and the notes', () => {
    expect(it5.hotels.map(h => h.name)).toEqual(['シュタイゲンベルガー ピラミッズ カイロと同等クラス', 'ソネスタ セント ジョージ ホテル ルクソール'])
    expect(it5.hotels[0].roomType).toBe('ツインまたはダブル')
    expect(it5.notes[0]).toMatch(/^●国際線/)
  })

  it('a page with no schedule says so instead of returning empty days silently', () => {
    expect(parseTourItinerary('<h2>x</h2>').problems).toEqual(['The page has no day-by-day schedule.'])
  })

  it('a box for several days 「8-9日目」 is one entry covering both, and the count follows it', () => {
    const ranged = TOUR_PAGE_5_DAYS.replace('<p class="date">4日目</p>', '<p class="date">4-5日目</p>')
    const cut = ranged.slice(0, ranged.lastIndexOf('<div class="schedule-box">')) + ranged.slice(ranged.indexOf('<div class="schedule-detail">'))
    const it = parseTourItinerary(cut)
    expect(it.days.map(d => [d.day, d.throughDay])).toEqual([[1, undefined], [2, undefined], [3, undefined], [4, 5]])
    expect(it.problems).toEqual([])
  })

  it('a day count that disagrees with 旅行日数 is reported', () => {
    const cut = TOUR_PAGE_5_DAYS.replace('5日間</span>', '6日間</span>')
    expect(parseTourItinerary(cut).problems).toEqual(['The page says 6 days but shows 5.'])
  })
})

describe('marks and places', () => {
  it('meal marks', () => {
    expect(mealFromText('○')).toEqual({ mark: 'included', note: null })
    expect(mealFromText('〇')).toEqual({ mark: 'included', note: null })
    expect(mealFromText('×')).toEqual({ mark: 'not_included', note: null })
    expect(mealFromText('機内')).toEqual({ mark: 'in_flight', note: null })
    expect(mealFromText('モロヘイヤ')).toEqual({ mark: 'dish', note: 'モロヘイヤ' })
    expect(mealFromText('')).toEqual({ mark: 'unstated', note: null })
  })
  it('the website writes the oasis town with the oasis in brackets', () => {
    expect(resolveOvernight('バウィティ［バハレイヤ オアシス］')).toEqual({ city: 'Bahariya Oasis', kind: 'hotel', known: true })
  })
  it('an unknown place is kept as written and flagged, never guessed', () => {
    expect(resolveOvernight('シワ')).toEqual({ city: 'シワ', kind: 'unknown', known: false })
  })
})

// The fixture's own title — a different title is a change, as it should be.
const TITLE = '★国内線で楽々★エジプト5日間 ギザ＆ルクソール'
const content = (html = TOUR_PAGE_5_DAYS) => {
  const it = parseTourItinerary(html)
  return { title: TITLE, itinerary: { days: it.days, hotels: it.hotels, notes: it.notes } }
}
const read = (html = TOUR_PAGE_5_DAYS, over: Partial<PageRead> = {}): PageRead =>
  ({ pageId: '100', url: 'https://w.example/detail.php?id=100', code: 'NGO502', title: TITLE, withdrawn: false, itinerary: parseTourItinerary(html), ...over })
const row = (over: Partial<WebsiteTourRow> = {}): WebsiteTourRow => {
  const c = content()
  return { id: 'r1', tour_code: 'NGO502', page_id: '100', page_url: null, title: TITLE, withdrawn: false, listed: true, content: c, content_hash: itineraryHash(c.itinerary, c.title), ...over }
}
const NOW = '2026-11-30T18:00:00.000Z'

describe('planWrite — what one reading stores', () => {
  it('a tour never seen is new, stored with its content', () => {
    const p = planWrite(null, read(), NOW)
    expect(p.outcome).toBe('new')
    expect(p.insert).toBe(true)
    expect(p.patch).toMatchObject({ tour_code: 'NGO502', change_seen: true })
  })

  it('the same content is unchanged — only the read time moves', () => {
    const p = planWrite(row(), read(), NOW)
    expect(p.outcome).toBe('unchanged')
    expect(p.patch).not.toHaveProperty('content')
    expect(p.patch).toMatchObject({ last_read_at: NOW, read_error: null })
  })

  it('a changed line is a change, kept with what it was before, and waits to be seen', () => {
    const edited = TOUR_PAGE_5_DAYS.replace('◎メムノンの巨像', '◎メムノンの巨像（車窓）')
    const p = planWrite(row(), read(edited), NOW)
    expect(p.outcome).toBe('changed')
    expect(p.patch).toMatchObject({ change_seen: false, changed_at: NOW })
    expect(p.patch.previous_content).toEqual(row().content)
    expect(p.change?.structural).toBe(false)
    expect(p.change?.days).toHaveLength(1)
    expect(p.change?.days[0]).toMatchObject({ day: 3, kind: 'changed', fields: ['lines', 'sights'] })
  })

  it('a moved overnight is structural — it changes cost, so it always waits for staff', () => {
    const edited = TOUR_PAGE_5_DAYS.replace('宿泊地<span>ルクソール', '宿泊地<span>アスワン')
    const p = planWrite(row(), read(edited), NOW)
    expect(p.change?.structural).toBe(true)
    expect(p.change?.days[0].fields).toContain('overnight')
  })

  it('a page with no schedule is unreadable: the last good content is kept', () => {
    const p = planWrite(row(), read('<h2>redesigned</h2>'), NOW)
    expect(p.outcome).toBe('unreadable')
    expect(p.patch).not.toHaveProperty('content')
    expect(p.patch.read_error).toBe('The page has no day-by-day schedule.')
  })

  it('a withdrawn page that lost its schedule keeps the last real content', () => {
    const p = planWrite(row(), read('<h2>x</h2><p>このツアーの掲載は終了しております</p>', { withdrawn: true }), NOW)
    expect(p.outcome).toBe('unchanged')
    expect(p.patch).toMatchObject({ withdrawn: true })
    expect(p.patch).not.toHaveProperty('content')
  })
})

describe('diffItinerary', () => {
  it('a day added is structural; the first reading has nothing to compare', () => {
    const before = content()
    const after = { ...before, itinerary: { ...before.itinerary, days: [...before.itinerary.days, { ...before.itinerary.days[4], day: 6 }] } }
    const d = diffItinerary(before, after)
    expect(d.structural).toBe(true)
    expect(d.days.map(x => x.kind)).toEqual(['added'])
    expect(diffItinerary(null, after).structural).toBe(false)
  })
})

// ---------- the round, against a fake website ----------

function fakeSite(pages: Record<string, string>, list: string[]) {
  const requests: string[] = []
  const fetchImpl = (async (url: string) => {
    requests.push(url)
    const u = new URL(url)
    if (u.pathname.endsWith('/sch.php')) {
      const p = Number(u.searchParams.get('p') ?? 0)
      const ids = list.slice(p * 10, p * 10 + 10)
      return new Response(`<p>${list.length}件</p>` + (ids.length ? ids : list.slice(0, 10)).map(i => `<a href="detail.php?id=${i}">x</a>`).join(''))
    }
    const id = u.searchParams.get('id') ?? ''
    return pages[id] ? new Response(pages[id]) : new Response('gone', { status: 404 })
  }) as unknown as typeof fetch
  return { fetchImpl, requests }
}

function memoryStore(initial: WebsiteTourRow[] = []) {
  const rows = new Map(initial.map(r => [r.id, { ...r } as Record<string, unknown>]))
  let n = 0
  const store: RoundStore = {
    async load() { return [...rows.values()] as unknown as WebsiteTourRow[] },
    async insert(r) { rows.set(`new${++n}`, { id: `new${n}`, ...r }) },
    async update(id, patch) { rows.set(id, { ...rows.get(id), ...patch }) },
  }
  return { store, rows }
}

const pageWithCode = (code: string, html = TOUR_PAGE_5_DAYS) => html.replace('ツアーコード：NGO502', `ツアーコード：${code}`)

describe('runRound', () => {
  it('reads the list, then every page one at a time with a pause before each, and registers them on the first round', async () => {
    const list = Array.from({ length: 12 }, (_, i) => String(1000 + i))
    const pages = Object.fromEntries(list.map((id, i) => [id, pageWithCode(`T${i}`)]))
    const site = fakeSite(pages, list)
    const pauses: number[] = []
    const { store, rows } = memoryStore()
    const s = await runRound(store, { origin: 'https://w.example', fetchImpl: site.fetchImpl, sleep: async ms => { pauses.push(ms) } })
    expect(s).toMatchObject({ listed: 12, read: 12, new: 12, firstRound: true, changed: 0 })
    expect(rows.size).toBe(12)
    // 2 list pages + 12 tour pages; a pause before every request after the first.
    expect(site.requests).toHaveLength(14)
    expect(pauses).toHaveLength(13)
    expect(pauses.every(ms => ms === 5000)).toBe(true)
    expect(roundNotice(s!)?.title).toBe('Website tours: first reading done')
  })

  it('a later round reports only what changed; a page number change keeps the same tour (keyed by code)', async () => {
    const before = row({ id: 'r1', tour_code: 'NGO502', page_id: '100' })
    const site = fakeSite({ '200': TOUR_PAGE_5_DAYS.replace('◎カルナック神殿', '◎カルナック神殿（大列柱室）') }, ['200'])
    const { store, rows } = memoryStore([before])
    const s = await runRound(store, { origin: 'https://w.example', fetchImpl: site.fetchImpl, sleep: async () => {} })
    expect(s).toMatchObject({ new: 0, changed: 1, structural: 0, changedCodes: ['NGO502'] })
    expect(rows.get('r1')).toMatchObject({ page_id: '200', change_seen: false })
    expect(roundNotice(s!)?.message).toContain('1 changed (NGO502)')
  })

  it('a tour that drops off the list is checked once and marked withdrawn when its page says so', async () => {
    const before = row({ id: 'r1', tour_code: 'NGO502', page_id: '100' })
    const site = fakeSite({ '100': '<h2>x</h2>このツアーの掲載は終了しております', '300': pageWithCode('NEW1') }, ['300'])
    const { store, rows } = memoryStore([before])
    const s = await runRound(store, { origin: 'https://w.example', fetchImpl: site.fetchImpl, sleep: async () => {} })
    expect(rows.get('r1')).toMatchObject({ listed: false, withdrawn: true })
    expect(s).toMatchObject({ withdrawn: 1, withdrawnCodes: ['NGO502'], new: 1, newCodes: ['NEW1'] })
  })

  it('nothing to report → no notice', async () => {
    const site = fakeSite({ '100': TOUR_PAGE_5_DAYS }, ['100'])
    const { store } = memoryStore([row()])
    const s = await runRound(store, { origin: 'https://w.example', fetchImpl: site.fetchImpl, sleep: async () => {} })
    expect(roundNotice(s!)).toBeNull()
  })

  it('the list not answering stops the round and writes nothing', async () => {
    const fetchImpl = (async () => new Response('down', { status: 503 })) as unknown as typeof fetch
    const { store, rows } = memoryStore([row()])
    expect(await runRound(store, { origin: 'https://w.example', fetchImpl, sleep: async () => {} })).toBeNull()
    expect(rows.get('r1')).toMatchObject({ listed: true })
  })
})
