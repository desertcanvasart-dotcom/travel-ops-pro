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
  links: PublicPageLink[]
  /** The company's privacy policy, linked from the consent box. */
  privacyUrl: string
  /** Small print in the footer: registration numbers, associations. */
  footerLines: string[]
}

export const MAX_LINKS = 8
export const MAX_FOOTER_LINES = 12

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
  privacyUrl: '',
  footerLines: [],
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

/** Read a stored or submitted value into a complete, safe style. Unknown
 *  input reads as the default; each bad field falls back on its own. */
export function sanitizePublicPageStyle(input: unknown): PublicPageStyle {
  let v: unknown = input
  if (typeof v === 'string') {
    try { v = JSON.parse(v) } catch { v = null }
  }
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>
  const d = DEFAULT_PUBLIC_PAGE_STYLE

  const links: PublicPageLink[] = []
  for (const row of Array.isArray(o.links) ? o.links : []) {
    if (links.length >= MAX_LINKS) break
    const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>
    const label = text(r.label, 40)
    const url = safeUrl(r.url)
    if (label && url) links.push({ label, url })
  }

  const footerLines: string[] = []
  const rawLines = Array.isArray(o.footerLines)
    ? o.footerLines
    : typeof o.footerLines === 'string' ? o.footerLines.split(/\r?\n/) : []
  for (const line of rawLines) {
    if (footerLines.length >= MAX_FOOTER_LINES) break
    const t = text(line, 160)
    if (t) footerLines.push(t)
  }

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
    links,
    privacyUrl: safeUrl(o.privacyUrl),
    footerLines,
  }
}

/** Black or white, whichever reads on the given background. */
export function textOn(hex: string): '#ffffff' | '#111111' {
  const m = HEX.test(hex) ? hex.slice(1) : 'ffffff'
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.4 ? '#111111' : '#ffffff'
}
