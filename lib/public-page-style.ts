// ============================================
// How the customer's public pages look — the company's own website frame
// ============================================
// The order form (/order) is opened from the company's own website: a
// customer presses "book" on a tour page and lands here. If this page looks
// like a different shop, the journey feels broken — and the operator's
// customers (and the operator) will not trust it. So the page wears the
// company's website frame: its header colours, its menu, its footer.
//
// None of it is this application's to hard-code (another company installs
// the same app). It lives on the organization row, `public_page_style`
// (migration 20270127), edited in Settings → Company. The company's name,
// logo, tagline, phone, website and offices are NOT repeated here — the page
// reads them from the columns the company profile already has.
//
// Everything is checked on the way in AND on the way out: colours are
// #rrggbb, links are http(s) only (never javascript:), every list is capped.
// A value that fails is dropped, never guessed.

export interface PublicPageLink {
  label: string
  url: string
}

/** A menu item: its label may break over lines (\n, as the website sets
 *  them), and it may open a drop-down of link groups instead of a page —
 *  then its url may be empty. */
export interface MenuLink extends PublicPageLink {
  submenu?: PublicPageLink[][]
}

/** A footer column of links, optionally under a heading (e.g. the travel
 *  conditions a Japanese agency must link). */
export interface FooterColumn {
  title: string
  links: PublicPageLink[]
}

/** An office as the footer prints it: a heading and free lines, so the
 *  footer can read exactly as the company's website does. */
export interface FooterOffice {
  label: string
  lines: string[]
}

/** A membership / licence badge: an image and its words, optionally linked. */
export interface FooterBadge {
  imageUrl: string
  lines: string[]
  url: string
}

export interface BarPhone {
  label: string
  number: string
}

export interface PublicPageStyle {
  /** Header band behind the logo and phone. */
  headerBg: string
  /** The thin rule under the header and the small labels' colour. */
  accent: string
  /** Menu bar and footer. */
  navBg: string
  /** The main buttons (review, send). */
  buttonBg: string
  /** A logo drawn for the header band (often a light version for a dark
   *  header). Empty = the company logo from the profile. */
  headerLogoUrl: string
  /** The header's "contact us" button. Both or neither. */
  contactLabel: string
  contactUrl: string
  /** Office hours under the phone number, e.g. 受付時間 10:00～17:00. */
  hoursNote: string
  /** The menu across the top (and repeated in the footer). */
  links: MenuLink[]
  /** The line under the header logo, e.g. the company's full trading name.
   *  Empty = the company name from the profile. */
  headerNameLine: string
  /** The header's message beside the logo, line breaks kept. Empty = the
   *  company profile's tagline. */
  headerTagline: string
  /** The trail above the page title (ホーム ＞ ツアー検索 ＞ …); the last
   *  item is the page itself and needs no link. Empty = none. */
  breadcrumb: PublicPageLink[]
  /** The company's privacy policy, linked from the consent box. */
  privacyUrl: string
  /** The privacy policy itself, shown in full in a scrolling box above the
   *  order form's 「同意する」 — the way the company's own website form shows
   *  it. Line breaks kept. Empty = a short generic sentence and the link. */
  privacyText: string
  /** Small print in the footer, under the logo: registration numbers. */
  footerLines: string[]
  /** Footer link columns. Empty = the menu links, in one column. */
  footerColumns: FooterColumn[]
  /** The offices as the footer prints them. Empty = the company profile's
   *  offices (the same list the documents use). */
  footerOffices: FooterOffice[]
  /** Licence and association badges at the foot of the office grid. */
  footerBadges: FooterBadge[]
  /** The copyright line; {year} becomes the current year. Empty =
   *  "Copyright © <company name> All Rights Reserved." */
  copyright: string
  /** The contact bar fixed to the bottom of the screen once the visitor
   *  scrolls (logo, phone numbers, hours, contact button), with a back-to-top
   *  button above it. Off when it has no phone and no contact button. */
  bar: {
    enabled: boolean
    phones: BarPhone[]
    note: string
    contactLabel: string
    pageTopImageUrl: string
  }
  /** A button floating at the right edge (e.g. "search tours"): an image
   *  that links somewhere. Both or neither. */
  floatingLink: { imageUrl: string; url: string }
}

export const MAX_LINKS = 8
export const MAX_FOOTER_LINES = 12
export const MAX_FOOTER_COLUMNS = 3
export const MAX_COLUMN_LINKS = 12
export const MAX_FOOTER_OFFICES = 6
export const MAX_FOOTER_BADGES = 4
export const MAX_BAR_PHONES = 3
export const MAX_SUBMENU_LINKS = 12

/** The neutral look: a white header, grey rules, the app's own green
 *  buttons. What a company that has set nothing gets. */
export const DEFAULT_PUBLIC_PAGE_STYLE: PublicPageStyle = {
  headerBg: '#ffffff',
  accent: '#d1d5db',
  navBg: '#374151',
  buttonBg: '#647c47',
  headerLogoUrl: '',
  contactLabel: '',
  contactUrl: '',
  hoursNote: '',
  links: [],
  headerNameLine: '',
  headerTagline: '',
  breadcrumb: [],
  privacyUrl: '',
  privacyText: '',
  footerLines: [],
  footerColumns: [],
  footerOffices: [],
  footerBadges: [],
  copyright: '',
  bar: { enabled: false, phones: [], note: '', contactLabel: '', pageTopImageUrl: '' },
  floatingLink: { imageUrl: '', url: '' },
}

const HEX = /^#[0-9a-f]{6}$/i

function colour(v: unknown, fallback: string): string {
  return typeof v === 'string' && HEX.test(v.trim()) ? v.trim().toLowerCase() : fallback
}

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

/** An http(s) URL, or ''. Never javascript:, data:, or a relative path. */
export function safeUrl(v: unknown): string {
  if (typeof v !== 'string') return ''
  const raw = v.trim()
  if (!raw || raw.length > 500) return ''
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : ''
  } catch {
    return ''
  }
}

/** Multi-line text: line breaks kept (runs of blank lines folded to one),
 *  control characters dropped, each line trimmed, capped. */
function longText(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  return v
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .split('\n').map(l => l.replace(/[ \t　]+$/g, '').replace(/^[ \t]+/g, '')).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
}

const obj = (v: unknown): Record<string, unknown> =>
  (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>

/** Lines from a list or from text (one per line), trimmed, blanks dropped. */
function lines(v: unknown, maxLines: number, maxLen: number): string[] {
  const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\r?\n/) : []
  const out: string[] = []
  for (const line of raw) {
    if (out.length >= maxLines) break
    const t = text(line, maxLen)
    if (t) out.push(t)
  }
  return out
}

function linkList(v: unknown, max: number): PublicPageLink[] {
  const out: PublicPageLink[] = []
  for (const row of Array.isArray(v) ? v : []) {
    if (out.length >= max) break
    const r = obj(row)
    const label = text(r.label, 40)
    const url = safeUrl(r.url)
    if (label && url) out.push({ label, url })
  }
  return out
}

/** A label that may break over lines: each line tidied, at most 3. */
function multiLineLabel(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  return v.replace(/\r\n?/g, '\n').split('\n').map(l => text(l, max)).filter(Boolean).slice(0, 3).join('\n')
}

/** The top menu: labels may break; an item may carry a drop-down. */
function menuList(v: unknown, max: number): MenuLink[] {
  const out: MenuLink[] = []
  for (const row of Array.isArray(v) ? v : []) {
    if (out.length >= max) break
    const r = obj(row)
    const label = multiLineLabel(r.label, 40)
    const url = safeUrl(r.url)
    const submenu: PublicPageLink[][] = []
    for (const group of Array.isArray(r.submenu) ? r.submenu : []) {
      if (submenu.length >= 3) break
      const g = linkList(group, MAX_SUBMENU_LINKS)
      if (g.length) submenu.push(g)
    }
    if (label && (url || submenu.length)) out.push(submenu.length ? { label, url, submenu } : { label, url })
  }
  return out
}

/** Read a stored or submitted value into a complete, safe style. Unknown
 *  input reads as the default; each bad field falls back on its own. */
export function sanitizePublicPageStyle(input: unknown): PublicPageStyle {
  let v: unknown = input
  if (typeof v === 'string') {
    try { v = JSON.parse(v) } catch { v = null }
  }
  const o = obj(v)
  const d = DEFAULT_PUBLIC_PAGE_STYLE

  const links = menuList(o.links, MAX_LINKS)
  const breadcrumb: PublicPageLink[] = []
  for (const row of Array.isArray(o.breadcrumb) ? o.breadcrumb : []) {
    if (breadcrumb.length >= 5) break
    const r = obj(row)
    const label = text(r.label, 40)
    if (label) breadcrumb.push({ label, url: safeUrl(r.url) })
  }
  const footerLines = lines(o.footerLines, MAX_FOOTER_LINES, 160)

  const footerColumns: FooterColumn[] = []
  for (const col of Array.isArray(o.footerColumns) ? o.footerColumns : []) {
    if (footerColumns.length >= MAX_FOOTER_COLUMNS) break
    const c = obj(col)
    const column = { title: text(c.title, 40), links: linkList(c.links, MAX_COLUMN_LINKS) }
    if (column.title || column.links.length) footerColumns.push(column)
  }

  const footerOffices: FooterOffice[] = []
  for (const row of Array.isArray(o.footerOffices) ? o.footerOffices : []) {
    if (footerOffices.length >= MAX_FOOTER_OFFICES) break
    const r = obj(row)
    const office = { label: text(r.label, 60), lines: lines(r.lines, 6, 160) }
    if (office.label || office.lines.length) footerOffices.push(office)
  }

  const footerBadges: FooterBadge[] = []
  for (const row of Array.isArray(o.footerBadges) ? o.footerBadges : []) {
    if (footerBadges.length >= MAX_FOOTER_BADGES) break
    const r = obj(row)
    const badge = { imageUrl: safeUrl(r.imageUrl), lines: lines(r.lines, 5, 120), url: safeUrl(r.url) }
    if (badge.imageUrl || badge.lines.length) footerBadges.push(badge)
  }

  const b = obj(o.bar)
  const phones: BarPhone[] = []
  for (const row of Array.isArray(b.phones) ? b.phones : []) {
    if (phones.length >= MAX_BAR_PHONES) break
    const r = obj(row)
    const number = text(r.number, 30)
    if (/\d/.test(number)) phones.push({ label: text(r.label, 20), number })
  }
  const fl = obj(o.floatingLink)
  const flImage = safeUrl(fl.imageUrl)
  const flUrl = safeUrl(fl.url)

  const contactLabel = text(o.contactLabel, 30)
  const contactUrl = safeUrl(o.contactUrl)

  return {
    headerBg: colour(o.headerBg, d.headerBg),
    accent: colour(o.accent, d.accent),
    navBg: colour(o.navBg, d.navBg),
    buttonBg: colour(o.buttonBg, d.buttonBg),
    headerLogoUrl: safeUrl(o.headerLogoUrl),
    // A button needs both its words and its destination.
    contactLabel: contactLabel && contactUrl ? contactLabel : '',
    contactUrl: contactLabel && contactUrl ? contactUrl : '',
    hoursNote: text(o.hoursNote, 80),
    headerNameLine: text(o.headerNameLine, 120),
    headerTagline: longText(o.headerTagline, 200).split('\n').filter(Boolean).slice(0, 3).join('\n'),
    breadcrumb,
    links,
    privacyUrl: safeUrl(o.privacyUrl),
    privacyText: longText(o.privacyText, 8000),
    footerLines,
    footerColumns,
    footerOffices,
    footerBadges,
    copyright: text(o.copyright, 120),
    bar: {
      enabled: b.enabled === true,
      phones,
      note: text(b.note, 80),
      contactLabel: text(b.contactLabel, 30),
      pageTopImageUrl: safeUrl(b.pageTopImageUrl),
    },
    floatingLink: flImage && flUrl ? { imageUrl: flImage, url: flUrl } : { imageUrl: '', url: '' },
  }
}

/** The copyright line, with {year} as this year. */
export function copyrightLine(style: PublicPageStyle, companyName: string, now: Date = new Date()): string {
  if (style.copyright) return style.copyright.replace(/\{year\}/g, String(now.getFullYear()))
  return companyName ? `Copyright © ${companyName} All Rights Reserved.` : ''
}

/** Black or white, whichever reads on the given background. */
export function textOn(hex: string): '#ffffff' | '#111111' {
  const m = HEX.test(hex) ? hex.slice(1) : 'ffffff'
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.4 ? '#111111' : '#ffffff'
}
