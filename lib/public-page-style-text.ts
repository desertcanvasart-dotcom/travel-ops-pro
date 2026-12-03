// ============================================
// The page look's lists as the Settings card edits them — plain text
// ============================================
// One item per line, "label | link"; offices as blocks separated by a blank
// line, the first line the office's name. That is how they read on the page,
// and what lib/public-page-style.ts sanitizes on save.

import { MAX_FOOTER_BADGES, MAX_FOOTER_COLUMNS, type PublicPageStyle } from '@/lib/public-page-style'

export const linksToText = (links: { label: string; url: string }[]) => links.map(l => `${l.label} | ${l.url}`).join('\n')
export const textToLinks = (t: string) => t.split('\n').map(line => {
  const i = line.lastIndexOf('|')
  return i < 0 ? { label: '', url: '' } : { label: line.slice(0, i).trim(), url: line.slice(i + 1).trim() }
}).filter(l => l.label || l.url)
export const phonesToText = (phones: { label: string; number: string }[]) => phones.map(p => (p.label ? `${p.label} | ${p.number}` : p.number)).join('\n')
export const textToPhones = (t: string) => t.split('\n').map(line => {
  const i = line.lastIndexOf('|')
  return i < 0 ? { label: '', number: line.trim() } : { label: line.slice(0, i).trim(), number: line.slice(i + 1).trim() }
}).filter(p => p.number)
// Offices: blocks separated by a blank line; a block's first line is its name.
export const officesToText = (offices: { label: string; lines: string[] }[]) => offices.map(o => [o.label, ...o.lines].join('\n')).join('\n\n')
export const textToOffices = (t: string) => t.split(/\n\s*\n/).map(block => {
  const [label = '', ...lines] = block.split('\n').map(l => l.trim()).filter(Boolean)
  return { label, lines }
}).filter(o => o.label || o.lines.length)

export interface FooterText {
  columns: Array<{ title: string; links: string }>
  offices: string
  phones: string
  badges: Array<{ imageUrl: string; url: string; lines: string }>
}
export const footerTextOf = (s: PublicPageStyle): FooterText => ({
  columns: Array.from({ length: MAX_FOOTER_COLUMNS }, (_, i) => ({
    title: s.footerColumns[i]?.title ?? '',
    links: linksToText(s.footerColumns[i]?.links ?? []),
  })),
  offices: officesToText(s.footerOffices),
  phones: phonesToText(s.bar.phones),
  badges: Array.from({ length: MAX_FOOTER_BADGES }, (_, i) => ({
    imageUrl: s.footerBadges[i]?.imageUrl ?? '',
    url: s.footerBadges[i]?.url ?? '',
    lines: (s.footerBadges[i]?.lines ?? []).join('\n'),
  })),
})



/** The style fields the footer text stands for (to be sanitized on save). */
export function styleFromFooterText(ft: FooterText, bar: PublicPageStyle['bar']) {
  return {
    footerColumns: ft.columns.map(c => ({ title: c.title, links: textToLinks(c.links) })),
    footerOffices: textToOffices(ft.offices),
    footerBadges: ft.badges.map(b => ({ imageUrl: b.imageUrl, url: b.url, lines: b.lines.split('\n') })),
    bar: { ...bar, phones: textToPhones(ft.phones) },
  }
}

/** A menu item's drop-down: groups separated by a blank line, one
 *  "label | link" per line. */
export const submenuToText = (submenu: { label: string; url: string }[][] | undefined) =>
  (submenu ?? []).map(g => linksToText(g)).join('\n\n')
export const textToSubmenu = (t: string) =>
  t.split(/\n\s*\n/).map(block => textToLinks(block)).filter(g => g.length)

/** The breadcrumb: one per line, "label | link", the link optional (the
 *  last step, the page itself, has none). */
export const crumbsToText = (crumbs: { label: string; url: string }[]) =>
  crumbs.map(c => (c.url ? `${c.label} | ${c.url}` : c.label)).join('\n')
export const textToCrumbs = (t: string) => t.split('\n').map(line => {
  const i = line.lastIndexOf('|')
  return i < 0 ? { label: line.trim(), url: '' } : { label: line.slice(0, i).trim(), url: line.slice(i + 1).trim() }
}).filter(c => c.label)
