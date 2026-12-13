// ============================================
// The tour-up.jp order form → a structured order
// ============================================
// A.T.S sells its programmes from a fixed inquiry form on tour-up.jp
// (お問合せフォーム). The customer fills labelled fields — tour code, first and
// second departure date, party, contact, name in kanji / kana / romaji, sex,
// birth date, address — and the office receives the answers by email as a
// label-and-value dump of the same form. That is a document, not a
// conversation: it is read here deterministically, label by label, instead
// of being guessed at by the conversational parser (which knows nothing of
// tour codes and would drop the birth dates and address the 日程表 and
// contract need).
//
// Tolerant of the ways such a dump is laid out — "label：value", "label\n
// value", full- or half-width colons and digits, 年/月/日 dates, repeated
// email confirmation field — and of a companion block per traveller.
// Pure; the route matches the programme and writes.
//
// The website's own notification email — 【T-UP】…, "●label：value" lines,
// the travellers in ●代表者 / ●同行者N blocks, package and optional tours —
// is read by lib/intake/tup-mail.ts; parseTourUpOrder hands it over.
import { looksLikeTupMail, parseTupMail, websitePageKey } from '@/lib/intake/tup-mail'

export interface OrderPerson {
  /** Romanised, as on the passport. */
  lastNameRomaji: string
  firstNameRomaji: string
  lastNameKanji?: string
  firstNameKanji?: string
  lastNameKana?: string
  firstNameKana?: string
  gender?: 'male' | 'female'
  /** YYYY-MM-DD */
  birthDate?: string
}

export interface TourUpOrder {
  inquiryType: string          // 申込み / お問合せ …
  tourCode: string
  tourTitle: string
  departureDate1: string       // YYYY-MM-DD
  departureDate2?: string
  departureAirport?: string    // 成田 / 羽田 / 関空 …
  adults: number
  children: number
  contactMethod?: 'email' | 'phone'
  email: string
  phone?: string
  lead: OrderPerson
  postalCode?: string
  prefecture?: string
  address?: string
  requests?: string
  companions: OrderPerson[]
  // ---- read from the website's own T-UP notification email (lib/intake/tup-mail.ts) ----
  /** 'optional' for an optional tour (オプショナルツアー, a day on the ground
   *  the customer adds); 'tour' for a programme. Absent = 'tour'. */
  productKind?: 'tour' | 'optional'
  /** The tour's page on the website (https://tour.ats-hj.com/opt_detail.php?id=67). */
  websiteUrl?: string
  /** 幼児 — infants, not counted in adults or children. */
  infants?: number
  /** 小計 — what the website showed the customer, in yen. Theirs, not ours. */
  websiteSubtotalJpy?: number
  /** 料金備考 — the website's price notes (single supplement, peak season …). */
  priceNotes?: string
  /** 第1希望日基本旅行代金 / 第2希望日基本旅行代金 — the website's BASE fare per
   *  person for each preferred date, as a package-tour notification gives it
   *  instead of a 小計. Base fare only: surcharges may come on top. */
  websiteBaseFare1?: WebsiteBaseFare
  websiteBaseFare2?: WebsiteBaseFare
}

/** "大人 348,000円 子供 300,000円" — yen per person, by band. */
export interface WebsiteBaseFare {
  adultJpy?: number
  childJpy?: number
  /** 幼児 (under 2): the flight only. */
  infantJpy?: number
}

const Z2H: Record<string, string> = {}
for (let i = 0; i < 10; i++) Z2H[String.fromCharCode(0xff10 + i)] = String(i)
'ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺ'.split('').forEach((c, i) => { Z2H[c] = String.fromCharCode(65 + i) })
'ａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐｑｒｓｔｕｖｗｘｙｚ'.split('').forEach((c, i) => { Z2H[c] = String.fromCharCode(97 + i) })
Z2H['：'] = ':'; Z2H['－'] = '-'; Z2H['ー'] = 'ー'; Z2H['＠'] = '@'; Z2H['．'] = '.'; Z2H['　'] = ' '; Z2H['（'] = '('; Z2H['）'] = ')'

/** Half-width digits, letters and punctuation; one space per run of blanks. */
export function normalizeJa(text: string): string {
  return text.replace(/[０-９Ａ-Ｚａ-ｚ：－＠．　（）]/g, c => Z2H[c] ?? c)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
}

/** Does this text look like the tour-up.jp order form — the website's T-UP
 *  notification (package or optional tour) or the canonical document? Cheap,
 *  for routing. */
export function looksLikeTourUpOrder(text: string): boolean {
  const t = normalizeJa(text)
  if (looksLikeTupMail(t)) return true
  return /ツアーコード/.test(t) && /(希望出発日|出発日)/.test(t) && /(参加人数|大人)/.test(t)
}

const LABELS = {
  inquiryType: ['問合せ種別', 'お問合せ種別', '問い合わせ種別'],
  tourCode: ['ツアーコード'],
  tourTitle: ['ツアータイトル', 'ツアー名'],
  dep1: ['出発日(第1希望)', '出発日（第1希望）', '第1希望', '希望出発日'],
  dep2: ['出発日(第2希望)', '出発日（第2希望）', '第2希望'],
  airport: ['出発地'],
  contact: ['希望連絡方法'],
  email: ['メールアドレス'],
  phone: ['電話番号'],
  nameKanji: ['お名前(漢字)', 'お名前（漢字）'],
  nameKana: ['お名前(カナ)', 'お名前（カナ）'],
  gender: ['性別'],
  birth: ['生年月日'],
  requests: ['ご要望・質問など', 'ご要望', 'ご質問'],
  nameRomaji: ['お名前(ローマ字)', 'お名前（ローマ字）', 'お名前'],
  address: ['ご住所'],
} as const

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The text after `label` up to the end of that line (or the next label). */
function after(text: string, labels: readonly string[], opts: { multiline?: boolean } = {}): string | undefined {
  for (const label of labels) {
    const re = new RegExp(`(?:^|\\n)[ \\t■●・\\-]*${esc(label)}[ \\t]*(?:必須)?[ \\t]*[:：]?[ \\t]*([^\\n]*)`)
    const m = text.match(re)
    if (!m) continue
    let value = m[1].trim()
    if (opts.multiline) {
      // Free text runs until the next "label:" line or a blank line.
      const rest = text.slice(m.index! + m[0].length)
      const more = rest.match(/^((?:\n(?![^\n]*[:：]\s*\S)[^\n]*)*)/)
      if (more) value = (value + more[1]).trim()
    }
    if (!value) {
      // "label" on one line, the value on the next.
      const rest = text.slice(m.index! + m[0].length)
      const next = rest.match(/^\n[ \t]*([^\n]+)/)
      if (next && !/[:：]\s*\S/.test(next[1])) value = next[1].trim()
    }
    return value || undefined
  }
  return undefined
}

/** "2026年9月18日", "2026/9/18", "2026-09-18" → "2026-09-18". */
export function parseJaDate(s: string | undefined): string | undefined {
  if (!s) return undefined
  const m = normalizeJa(s).match(/(\d{4})\s*[年/\-.]\s*(\d{1,2})\s*[月/\-.]\s*(\d{1,2})/)
  if (!m) return undefined
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return undefined
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function twoNames(value: string | undefined, a: RegExp, b: RegExp): [string, string] | undefined {
  if (!value) return undefined
  const v = value.replace(/[:：]/g, ' ')
  const last = v.match(a)?.[1]?.trim()
  const first = v.match(b)?.[1]?.trim()
  if (last || first) return [last ?? '', first ?? '']
  // No sub-labels: "山田 太郎" / "YAMADA TARO"
  const parts = v.trim().split(/\s+/)
  if (parts.length >= 2) return [parts[0], parts.slice(1).join(' ')]
  return [v.trim(), '']
}

export function parseGender(v: string | undefined): 'male' | 'female' | undefined {
  if (!v) return undefined
  if (/女|female|F\b/i.test(v)) return 'female'
  if (/男|male|M\b/i.test(v)) return 'male'
  return undefined
}

/** Parse the order email. Null when the text is not this form. */
export function parseTourUpOrder(raw: string): TourUpOrder | null {
  const text = normalizeJa(raw)
  // The website's own notification (●label：value) has its own reader.
  if (looksLikeTupMail(text)) return parseTupMail(text)
  if (!looksLikeTourUpOrder(text)) return null

  const tourCode = (after(text, LABELS.tourCode) ?? '').replace(/\s+/g, '').toUpperCase()
  const dep1 = parseJaDate(after(text, LABELS.dep1))
  const dep2Raw = after(text, LABELS.dep2)
  const dep2 = dep2Raw && !/^[-—–\s]*$/.test(dep2Raw) ? parseJaDate(dep2Raw) : undefined
  if (!tourCode || !dep1) return null

  // 参加人数: 大人 1人 子供 0人 子供 0人 — on one line or several.
  const partyBlock = (() => {
    const i = text.indexOf('参加人数')
    return i >= 0 ? text.slice(i, i + 120) : text
  })()
  const adults = Number(partyBlock.match(/大人\s*[:：]?\s*(\d+)/)?.[1] ?? 0)
  const children = [...partyBlock.matchAll(/子供\s*[:：]?\s*(\d+)/g)].reduce((s, m) => s + Number(m[1]), 0)

  const contactRaw = after(text, LABELS.contact)
  const contactMethod = contactRaw ? (/電話/.test(contactRaw) && !/メール/.test(contactRaw) ? 'phone' : 'email') : undefined
  const email = (text.match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/)?.[0] ?? '').toLowerCase()
  const phone = after(text, LABELS.phone)?.replace(/[^\d+\-()]/g, '') || undefined

  const kanji = twoNames(after(text, LABELS.nameKanji), /姓\s*([^\s名]+)/, /名\s*(\S+)/)
  const kana = twoNames(after(text, LABELS.nameKana), /セイ\s*([^\sメ]+)/, /メイ\s*(\S+)/)
  // The romaji block sits in the passenger section, after the kanji one.
  const romajiSection = text.slice(Math.max(text.indexOf('ローマ字'), text.lastIndexOf('お名前')))
  const romaji = twoNames(after(romajiSection, LABELS.nameRomaji) ?? after(romajiSection, ['姓']), /姓\s*([A-Za-z\-']+)/, /名\s*([A-Za-z\-' ]+)/)

  const addrRaw = after(text, LABELS.address, { multiline: true }) ?? ''
  const postal = addrRaw.match(/〒?\s*(\d{3}-?\d{4})/)?.[1]
  const prefecture = addrRaw.match(/(北海道|東京都|京都府|大阪府|[^\s\d〒()（）]{2,3}県)/)?.[1]
  const address = addrRaw.replace(/〒?\s*\d{3}-?\d{4}/, '').replace(/\(例[^)]*\)/, '').replace(prefecture ?? '', '').replace(/--都道府県--/, '').trim() || undefined

  const lead: OrderPerson = {
    lastNameRomaji: romaji?.[0] ?? '',
    firstNameRomaji: romaji?.[1] ?? '',
    lastNameKanji: kanji?.[0] || undefined,
    firstNameKanji: kanji?.[1] || undefined,
    lastNameKana: kana?.[0] || undefined,
    firstNameKana: kana?.[1] || undefined,
    gender: parseGender(after(text, LABELS.gender)),
    birthDate: parseJaDate(after(text, LABELS.birth)),
  }

  // Companions: "同行者1" … blocks, each with a romaji name, birth date, sex.
  const companions: OrderPerson[] = []
  for (const m of text.matchAll(/同行者\s*(\d+)[\s\S]*?(?=同行者\s*\d+|$)/g)) {
    const block = m[0]
    const names = twoNames(after(block, ['お名前', '氏名', 'お名前(ローマ字)']), /姓\s*([A-Za-z\-']+)/, /名\s*([A-Za-z\-' ]+)/)
    if (!names || (!names[0] && !names[1])) continue
    companions.push({
      lastNameRomaji: names[0], firstNameRomaji: names[1],
      gender: parseGender(after(block, LABELS.gender)),
      birthDate: parseJaDate(after(block, LABELS.birth)),
    })
  }

  return {
    inquiryType: after(text, LABELS.inquiryType) ?? '',
    tourCode,
    tourTitle: after(text, LABELS.tourTitle) ?? '',
    departureDate1: dep1,
    departureDate2: dep2,
    departureAirport: after(text, LABELS.airport) || undefined,
    adults: adults || (companions.length + 1),
    children,
    contactMethod,
    email,
    phone,
    lead,
    postalCode: postal,
    prefecture,
    address,
    requests: after(text, LABELS.requests, { multiline: true }) || undefined,
    companions,
  }
}

// ---------- the canonical order document ----------
// Our own hosted order form (/order) submits structured fields; this renders
// them as the SAME label-and-value document the office email carries, so the
// parser above stays the one reader of orders however they arrive. Layout is
// deliberate, tuned to the parser: ご住所 is followed by a labelled line (its
// multiline capture stops at the next "label:"); the romaji name is the LAST
// お名前 line and the word ローマ字 appears nowhere (the parser slices from
// max(indexOf('ローマ字'), lastIndexOf('お名前')) — a ローマ字 later in the
// text would move the slice past the name); companions therefore use 氏名;
// ご要望 comes dead last because free text runs to the end of the document.
// formatTourUpOrder(o) then parseTourUpOrder() must round-trip —
// __tests__/lib/tour-up-format.test.ts holds that promise.

function jaDate(iso: string | undefined): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return `${y}年${m}月${d}日`
}

export function formatTourUpOrder(o: TourUpOrder): string {
  const lines: (string | null)[] = [
    '【お問合せフォーム】',
    '',
    `問合せ種別：${o.inquiryType || '申込み'}`,
    `ツアーコード：${o.tourCode}`,
    o.tourTitle ? `ツアータイトル：${o.tourTitle}` : null,
    `出発日（第1希望）：${jaDate(o.departureDate1)}`,
    o.departureDate2 ? `出発日（第2希望）：${jaDate(o.departureDate2)}` : null,
    o.departureAirport ? `出発地：${o.departureAirport}` : null,
    `参加人数：大人 ${o.adults}人 子供 ${o.children}人`,
    o.contactMethod ? `希望連絡方法：${o.contactMethod === 'phone' ? '電話' : 'メール'}` : null,
    `メールアドレス：${o.email}`,
    o.phone ? `電話番号：${o.phone}` : null,
    o.lead.lastNameKanji || o.lead.firstNameKanji
      ? `お名前（漢字）：姓 ${o.lead.lastNameKanji ?? ''} 名 ${o.lead.firstNameKanji ?? ''}`.trimEnd() : null,
    o.lead.lastNameKana || o.lead.firstNameKana
      ? `お名前（カナ）：セイ ${o.lead.lastNameKana ?? ''} メイ ${o.lead.firstNameKana ?? ''}`.trimEnd() : null,
    o.lead.gender ? `性別：${o.lead.gender === 'female' ? '女' : '男'}` : null,
    o.lead.birthDate ? `生年月日：${jaDate(o.lead.birthDate)}` : null,
    o.postalCode || o.prefecture || o.address
      ? `ご住所：〒${o.postalCode ?? ''} ${o.prefecture ?? ''}${o.address ?? ''}`.trimEnd() : null,
    `お名前：姓 ${o.lead.lastNameRomaji} 名 ${o.lead.firstNameRomaji}`,
  ]
  o.companions.forEach((c, i) => {
    lines.push('', `同行者${i + 1}`, `氏名：姓 ${c.lastNameRomaji} 名 ${c.firstNameRomaji}`)
    if (c.gender) lines.push(`性別：${c.gender === 'female' ? '女' : '男'}`)
    if (c.birthDate) lines.push(`生年月日：${jaDate(c.birthDate)}`)
  })
  if (o.requests) lines.push('', `ご要望・質問など：${o.requests}`)
  return lines.filter(l => l !== null).join('\n') + '\n'
}

// ---------- programme matching ----------
// The form's code and the loaded programme's code are the same product
// written by two hands: NEK803-ABCR on the website, NEK803-CR-ABS in the
// catalogue. The stem before the first dash (NEK803) is the product; the
// suffixes are the same letters in a different order. Exact first; then the
// stem when it names exactly one programme; else nothing — never a guess.
export function matchTemplateCode<T extends { template_code: string }>(code: string, templates: T[]): T | null {
  const norm = (s: string) => s.replace(/[\s_]/g, '').toUpperCase()
  const wanted = norm(code)
  const exact = templates.find(t => norm(t.template_code) === wanted)
  if (exact) return exact
  // The stem is the whole prefix with its number: KEK802 (Kansai) is not
  // EK802, and MSN-601 is MSN601, not every MSN programme.
  const stemOf = (s: string) => s.match(/^[A-Z]+-?\d{3,4}/)?.[0].replace('-', '') ?? null
  const stem = stemOf(wanted)
  if (!stem) return null
  const byStem = templates.filter(t => stemOf(norm(t.template_code)) === stem)
  return byStem.length === 1 ? byStem[0] : null
}

/** The programme an order names: the website page it was ordered from (the
 *  programme's website_url) when exactly one programme has that page, else
 *  the tour code (matchTemplateCode). Never a guess. */
export function matchProgramme<T extends { template_code: string; website_url?: string | null }>(
  order: Pick<TourUpOrder, 'tourCode' | 'websiteUrl'>,
  templates: T[],
): { template: T | null; matchedBy: 'website' | 'code' | null } {
  const page = websitePageKey(order.websiteUrl)
  if (page) {
    const byPage = templates.filter(t => websitePageKey(t.website_url) === page)
    if (byPage.length === 1) return { template: byPage[0], matchedBy: 'website' }
  }
  const byCode = matchTemplateCode(order.tourCode, templates)
  return { template: byCode, matchedBy: byCode ? 'code' : null }
}

/** Did the customer apply (申込み), or only ask (お問合せ …)? A form that
 *  names no type is an application — the paste page's documents and the
 *  hosted /order form say 申込み. Only an application becomes a trip by
 *  itself; a question is answered as an email (operator, 2026-10-23). */
export function isApplicationOrder(order: Pick<TourUpOrder, 'inquiryType'>): boolean {
  const kind = (order.inquiryType ?? '').trim()
  return kind === '' || /申込|申し込/.test(kind)
}
