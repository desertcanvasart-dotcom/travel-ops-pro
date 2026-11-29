// ============================================
// A tour page's day-by-day programme, read from the company website
// ============================================
// The website is where a tour's programme is written (operator, 2026-11-29);
// the itinerary reader keeps the app in step with it (handover plan
// itinerary-reader-plan-2026-11-29). This file is the READING: pure, HTML in,
// structure out. No network, no database.
//
// The page (detail.php) carries, in this order:
//   <div class="schedule-box">                       one per day
//     <div class="schedule-head">
//       <p class="date">2日目</p>
//       <p class="hotel">宿泊地<span>カイロ<span></p>  (the span is never closed)
//     <div class="schedule-info">
//       【11:00予定】カイロ到着後、…<br />            the day, line by line
//       ◎クフ王のピラミッド（内部入場確定）<br />      ◎ = a sight, then its blurb
//       <span class="meal">朝：機内</span><span class="meal">昼：○</span>…
//   <div class="schedule-detail"> 日程備考 …           notes for the whole tour
//   <div class="inner hotelinfo"> ホテル名 / 利用形態   the planned hotels
//
// The marks are the ones the August Word importer reads
// (scripts/lib/parse-program.mjs): ○/〇 included, ×/✕ not, 機内 in flight,
// anything else a dish name. NEVER invent: an overnight label not in the list
// is kept as written and reported as a problem.

import { createHash } from 'node:crypto'

export type MealMark = 'included' | 'not_included' | 'in_flight' | 'dish' | 'unstated'

export interface WebsiteMeal {
  mark: MealMark
  /** The dish name (mark 'dish') or the words after ○, e.g. 軽食（スナック）. */
  note: string | null
}

export type OvernightKind = 'hotel' | 'cruise' | 'flight' | 'train' | 'vehicle' | 'none' | 'unknown'

export interface WebsiteDay {
  day: number
  /** A box that covers several days, 「8-9日目」: the last of them. Absent
   *  for a single day. Those days share the box's text and meals. */
  throughDay?: number
  /** 宿泊地 as the page writes it. */
  overnightLabel: string
  overnightCity: string | null
  overnightKind: OvernightKind
  /** The day's text, line by line, sights included, meals not. */
  lines: string[]
  /** The ◎ lines, without the ◎. */
  sights: string[]
  meals: { breakfast: WebsiteMeal; lunch: WebsiteMeal; dinner: WebsiteMeal }
}

export interface WebsiteHotel {
  name: string
  roomType: string | null
}

export interface WebsiteItinerary {
  days: WebsiteDay[]
  hotels: WebsiteHotel[]
  /** 日程備考, line by line. */
  notes: string[]
  /** What the page could not be read as — shown to staff, never guessed. */
  problems: string[]
}

/** Overnight labels as the website writes them. Same places as the Word
 *  importer's list, plus the website's own spellings. */
const OVERNIGHT: Record<string, { city: string | null; kind: OvernightKind }> = {
  カイロ: { city: 'Cairo', kind: 'hotel' },
  ギザ: { city: 'Giza', kind: 'hotel' },
  アスワン: { city: 'Aswan', kind: 'hotel' },
  ルクソール: { city: 'Luxor', kind: 'hotel' },
  'アブ・シンベル': { city: 'Abu Simbel', kind: 'hotel' },
  アブシンベル: { city: 'Abu Simbel', kind: 'hotel' },
  ハルガダ: { city: 'Hurghada', kind: 'hotel' },
  バハレヤーオアシス: { city: 'Bahariya Oasis', kind: 'hotel' },
  バハレヤオアシス: { city: 'Bahariya Oasis', kind: 'hotel' },
  // The website writes the oasis town with the oasis in brackets.
  バウィティ: { city: 'Bahariya Oasis', kind: 'hotel' },
  アレキサンドリア: { city: 'Alexandria', kind: 'hotel' },
  死海: { city: 'Dead Sea', kind: 'hotel' },
  ペトラ: { city: 'Petra', kind: 'hotel' },
  アンマン: { city: 'Amman', kind: 'hotel' },
  // A stopover night on the way (Emirates via Dubai).
  ドバイ: { city: 'Dubai', kind: 'hotel' },
  船中泊: { city: 'Nile Cruise', kind: 'cruise' },
  クルーズ船: { city: 'Nile Cruise', kind: 'cruise' },
  機中泊: { city: null, kind: 'flight' },
  機内泊: { city: null, kind: 'flight' },
  列車泊: { city: null, kind: 'train' },
  車中泊: { city: null, kind: 'vehicle' },
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ', '&#44;': ',' }
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|nbsp|#39|#44);/g, m => ENTITIES[m] ?? m)
const strip = (html: string) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/　/g, ' ').replace(/\s+/g, ' ').trim()
const FULLWIDTH = '０１２３４５６７８９'
const ascii = (s: string) => s.replace(/[０-９]/g, c => String(FULLWIDTH.indexOf(c)))

/** Lines of a block of HTML, split at <br>, tags removed, blanks dropped. */
function htmlLines(html: string): string[] {
  return html
    .split(/<br\s*\/?>/i)
    .map(strip)
    .filter(Boolean)
}

const INCLUDED = new Set(['○', '〇', 'ホテル', 'クルーズ', 'ビュッフェ', '船内', '機内食'])
const EXCLUDED = new Set(['×', 'X', 'x', '✕', '✖', '－', '-', 'なし'])
const IN_FLIGHT = new Set(['機内', '機'])

/** One meal tag's value: 「○」「×」「機内」「○（軽食（スナック））」「モロヘイヤ」. */
export function mealFromText(raw: string): WebsiteMeal {
  const v = strip(raw).replace(/^[：:]+/, '')
  if (!v) return { mark: 'unstated', note: null }
  if (EXCLUDED.has(v)) return { mark: 'not_included', note: null }
  if (IN_FLIGHT.has(v)) return { mark: 'in_flight', note: null }
  if (INCLUDED.has(v)) return { mark: 'included', note: null }
  // ○ with words after it: included, the words a note (e.g. a light lunch).
  const withNote = v.match(/^[○〇]\s*[（(](.+)[）)]$/)
  if (withNote) return { mark: 'included', note: withNote[1].trim() }
  return { mark: 'dish', note: v }
}

/** Where the party sleeps. Unknown labels are kept and reported. */
export function resolveOvernight(label: string): { city: string | null; kind: OvernightKind; known: boolean } {
  // バウィティ［バハレイヤ オアシス］ → バウィティ: the bracket only explains.
  const key = label.replace(/[［\[（(].*$/, '').replace(/\s/g, '')
  if (!key) return { city: null, kind: 'none', known: true }
  const hit = OVERNIGHT[key]
  return hit ? { ...hit, known: true } : { city: label, kind: 'unknown', known: false }
}

const UNSTATED: WebsiteMeal = { mark: 'unstated', note: null }

function parseDay(box: string, problems: string[]): WebsiteDay | null {
  const dayText = box.match(/class="date"[^>]*>([\s\S]*?)<\/p>/)
  // 「2日目」, or a range 「8-9日目」 for days that share one description.
  const label = dayText ? ascii(strip(dayText[1])).match(/(\d{1,2})(?:\s*[-‐－−〜~～]\s*(\d{1,2}))?\s*日目/) : null
  const n = label ? Number(label[1]) : NaN
  const through = label?.[2] ? Number(label[2]) : undefined
  if (!Number.isFinite(n)) {
    problems.push('A day box has no 「N日目」 heading.')
    return null
  }
  // 宿泊地<span>カイロ<span>: the label runs to the next tag.
  const hotel = box.match(/class="hotel"[^>]*>[\s\S]*?宿泊地\s*<span[^>]*>([^<]*)/)
  const overnightLabel = hotel ? strip(hotel[1]) : ''
  const overnight = resolveOvernight(overnightLabel)
  if (!overnight.known) problems.push(`Day ${n}: overnight 「${overnightLabel}」 is not a known place.`)

  const info = box.match(/class="schedule-info"[^>]*>([\s\S]*)$/)
  const infoHtml = info ? info[1] : ''
  const meals = { breakfast: UNSTATED, lunch: UNSTATED, dinner: UNSTATED }
  for (const m of infoHtml.matchAll(/<span class="meal">([\s\S]*?)<\/span>(?=\s*(?:<span class="meal">|<\/div>|$))/g)) {
    const tag = strip(m[1])
    const slot = tag.match(/^(朝|昼|夜)\s*[：:]\s*(.*)$/)
    if (!slot) continue
    const meal = mealFromText(slot[2])
    if (slot[1] === '朝') meals.breakfast = meal
    else if (slot[1] === '昼') meals.lunch = meal
    else meals.dinner = meal
  }
  const body = infoHtml.replace(/<span class="meal">[\s\S]*$/, '')
  const lines = htmlLines(body)
  return {
    day: n,
    ...(through && through > n ? { throughDay: through } : {}),
    overnightLabel,
    overnightCity: overnight.city,
    overnightKind: overnight.kind,
    lines,
    sights: lines.filter(l => l.startsWith('◎')).map(l => l.replace(/^◎\s*/, '')),
    meals,
  }
}

/** The day-by-day programme of a tour page (detail.php). */
export function parseTourItinerary(html: string): WebsiteItinerary {
  const problems: string[] = []
  const days: WebsiteDay[] = []
  // Each box runs to the next box or the notes block — the closing divs are
  // not counted on, since the page's own markup is not balanced.
  const start = html.indexOf('<div class="schedule-box">')
  if (start === -1) {
    return { days, hotels: [], notes: [], problems: ['The page has no day-by-day schedule.'] }
  }
  const endMarker = html.indexOf('class="schedule-detail"', start)
  const section = html.slice(start, endMarker === -1 ? undefined : endMarker)
  for (const box of section.split(/<div class="schedule-box">/).slice(1)) {
    const day = parseDay(box, problems)
    if (day) days.push(day)
  }
  let expected = 1
  for (const d of days) {
    if (d.day !== expected) problems.push(`Day ${expected} is labelled 「${d.day}日目」.`)
    expected = (d.throughDay ?? d.day) + 1
  }
  const dayCount = days.length ? (days[days.length - 1].throughDay ?? days[days.length - 1].day) : 0

  const notesBlock = endMarker === -1 ? null : html.slice(endMarker).match(/<p class="TextBody">([\s\S]*?)<\/p>/)
  const notes = notesBlock ? htmlLines(notesBlock[1]) : []

  const hotels: WebsiteHotel[] = []
  const hotelInfo = html.match(/class="inner hotelinfo"[^>]*>([\s\S]*?)<\/div>/)
  if (hotelInfo) {
    for (const table of hotelInfo[1].split(/<table/i).slice(1)) {
      const name = table.match(/ホテル名\s*<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/)
      const room = table.match(/利用形態\s*<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/)
      const n = name ? strip(name[1]) : ''
      if (n) hotels.push({ name: n, roomType: room ? strip(room[1]) || null : null })
    }
  }

  const stated = html.match(/旅行日数\s*<\/span>\s*<span class="td">\s*(\d{1,2})\s*日間/)
  if (stated && Number(stated[1]) !== dayCount) {
    problems.push(`The page says ${stated[1]} days but shows ${dayCount}.`)
  }
  return { days, hotels, notes, problems }
}

/** A stable fingerprint of what the page says — a change of any word in the
 *  days, hotels or notes changes it; the fares and the page's 最終更新 do not. */
export function itineraryHash(it: Pick<WebsiteItinerary, 'days' | 'hotels' | 'notes'>, title: string | null): string {
  const canonical = JSON.stringify({ title: title ?? '', days: it.days, hotels: it.hotels, notes: it.notes })
  return createHash('sha256').update(canonical).digest('hex')
}

// ---------- what changed, for staff ----------

export interface DayChange {
  day: number
  kind: 'added' | 'removed' | 'changed'
  /** Which parts of the day differ. */
  fields: Array<'overnight' | 'lines' | 'sights' | 'meals'>
  before: WebsiteDay | null
  after: WebsiteDay | null
}

export interface ItineraryChange {
  /** A day was added or removed, or a night moved: it changes cost and price. */
  structural: boolean
  days: DayChange[]
  hotelsChanged: boolean
  notesChanged: boolean
  titleChanged: boolean
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Before → after, day by day. Structural = days added/removed or an
 *  overnight changed — the kind that always waits for staff (operator,
 *  2026-11-29); text-only changes are the kind phase 3 may apply itself. */
export function diffItinerary(
  before: { title: string | null; itinerary: Pick<WebsiteItinerary, 'days' | 'hotels' | 'notes'> } | null,
  after: { title: string | null; itinerary: Pick<WebsiteItinerary, 'days' | 'hotels' | 'notes'> },
): ItineraryChange {
  const b = before?.itinerary.days ?? []
  const a = after.itinerary.days
  const days: DayChange[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = b[i] ?? null
    const y = a[i] ?? null
    if (!x && y) { days.push({ day: y.day, kind: 'added', fields: [], before: null, after: y }); continue }
    if (x && !y) { days.push({ day: x.day, kind: 'removed', fields: [], before: x, after: null }); continue }
    if (!x || !y) continue
    const fields: DayChange['fields'] = []
    if (x.overnightLabel !== y.overnightLabel) fields.push('overnight')
    if (!same(x.lines, y.lines)) fields.push('lines')
    if (!same(x.sights, y.sights)) fields.push('sights')
    if (!same(x.meals, y.meals)) fields.push('meals')
    if (fields.length) days.push({ day: y.day, kind: 'changed', fields, before: x, after: y })
  }
  return {
    structural: before !== null && (a.length !== b.length || days.some(d => d.fields.includes('overnight'))),
    days,
    hotelsChanged: before !== null && !same(before.itinerary.hotels, after.itinerary.hotels),
    notesChanged: before !== null && !same(before.itinerary.notes, after.itinerary.notes),
    titleChanged: before !== null && (before.title ?? '') !== (after.title ?? ''),
  }
}
