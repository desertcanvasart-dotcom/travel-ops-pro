import { describe, it, expect } from 'vitest'
import { sanitizePublicPageStyle, safeUrl, textOn, DEFAULT_PUBLIC_PAGE_STYLE, MAX_LINKS } from '@/lib/public-page-style'
import { frameFromOrgRow, EMPTY_FRAME } from '@/lib/public-site-frame'

// The order form (/order) wears the company's own website frame
// (operator, 2026-11-29: customers arrive from the website's "book" button and
// must not feel sent somewhere else). The look is the company's, kept on its
// organization row — nothing here names a company.

describe('sanitizePublicPageStyle', () => {
  it('reads nothing as the neutral default', () => {
    expect(sanitizePublicPageStyle(null)).toEqual(DEFAULT_PUBLIC_PAGE_STYLE)
    expect(sanitizePublicPageStyle('not json')).toEqual(DEFAULT_PUBLIC_PAGE_STYLE)
    expect(sanitizePublicPageStyle([1, 2])).toEqual(DEFAULT_PUBLIC_PAGE_STYLE)
  })

  it('keeps #rrggbb colours (lower-cased) and drops anything else field by field', () => {
    const s = sanitizePublicPageStyle({ headerBg: '#1E1E1E', accent: 'gold', navBg: '#002d52', buttonBg: 'url(x)' })
    expect(s.headerBg).toBe('#1e1e1e')
    expect(s.accent).toBe(DEFAULT_PUBLIC_PAGE_STYLE.accent)
    expect(s.navBg).toBe('#002d52')
    expect(s.buttonBg).toBe(DEFAULT_PUBLIC_PAGE_STYLE.buttonBg)
  })

  it('links: http(s) only, label and url both required, capped', () => {
    const links = [
      { label: 'Tours', url: 'https://example.com/tours' },
      { label: 'Bad', url: 'javascript:alert(1)' },
      { label: '', url: 'https://example.com/x' },
      { label: 'Rel', url: '/relative' },
      ...Array.from({ length: 12 }, (_, i) => ({ label: `L${i}`, url: `https://example.com/${i}` })),
    ]
    const s = sanitizePublicPageStyle({ links })
    expect(s.links[0]).toEqual({ label: 'Tours', url: 'https://example.com/tours' })
    expect(s.links.every(l => l.url.startsWith('https://'))).toBe(true)
    expect(s.links).toHaveLength(MAX_LINKS)
  })

  it('a contact button needs both its words and a safe link', () => {
    expect(sanitizePublicPageStyle({ contactLabel: 'Contact', contactUrl: 'data:text/html,x' })).toMatchObject({ contactLabel: '', contactUrl: '' })
    expect(sanitizePublicPageStyle({ contactLabel: 'Contact', contactUrl: 'https://example.com/c' })).toMatchObject({ contactLabel: 'Contact', contactUrl: 'https://example.com/c' })
  })

  it('footer lines from a list or from text, blanks dropped', () => {
    expect(sanitizePublicPageStyle({ footerLines: 'Licence 1\n\n  Member of X  ' }).footerLines).toEqual(['Licence 1', 'Member of X'])
    expect(sanitizePublicPageStyle({ footerLines: ['a', '', 'b'] }).footerLines).toEqual(['a', 'b'])
  })

  it('round-trips: what it returns, it accepts unchanged', () => {
    const once = sanitizePublicPageStyle({ headerBg: '#111111', links: [{ label: 'A', url: 'https://a.example/' }], privacyUrl: 'https://a.example/privacy', footerLines: ['x'] })
    expect(sanitizePublicPageStyle(once)).toEqual(once)
    expect(sanitizePublicPageStyle(JSON.stringify(once))).toEqual(once)
  })
})

describe('safeUrl / textOn', () => {
  it('safeUrl refuses non-http schemes and junk', () => {
    expect(safeUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(safeUrl('javascript:alert(1)')).toBe('')
    expect(safeUrl('example.com')).toBe('')
    expect(safeUrl(42)).toBe('')
  })
  it('textOn picks white on dark and dark on light', () => {
    expect(textOn('#1e1e1e')).toBe('#ffffff')
    expect(textOn('#002d52')).toBe('#ffffff')
    expect(textOn('#ffffff')).toBe('#111111')
    expect(textOn('#e77a0f')).toBe('#ffffff')
  })
})

describe('frameFromOrgRow', () => {
  it('an absent row is the empty frame', () => {
    expect(frameFromOrgRow(null)).toEqual(EMPTY_FRAME)
  })
  it('reads identity from the profile columns and the look from public_page_style', () => {
    const f = frameFromOrgRow({
      name: 'Example Travel', tagline: 'Trips', logo_url: 'https://cdn.example/logo.png', company_phone: '03-0000-0000',
      company_website: 'https://example.travel/', offices: [{ label: 'HQ', postal_code: '100-0001', address: 'Tokyo', tel: '03-0000-0000' }, { label: 'empty' }],
      public_page_style: { navBg: '#002d52' },
    })
    expect(f.name).toBe('Example Travel')
    expect(f.website).toBe('https://example.travel/')
    expect(f.offices).toEqual([{ label: 'HQ', postalCode: '100-0001', address: 'Tokyo', tel: '03-0000-0000', fax: '' }])
    expect(f.style.navBg).toBe('#002d52')
  })
  it('a logo or website that is not http(s) is left out, never rendered', () => {
    const f = frameFromOrgRow({ name: 'X', logo_url: 'javascript:1', company_website: 'ftp://x' })
    expect(f.logoUrl).toBe('')
    expect(f.website).toBe('')
  })
})

// Operator 2026-11-29: "make the footer identical" — link columns, the
// offices as the website prints them, badges, the copyright line, the contact
// bar fixed to the bottom and a floating button.
import { copyrightLine } from '@/lib/public-page-style'
import { footerTextOf, styleFromFooterText } from '@/lib/public-page-style-text'

const FULL = {
  footerLines: ['Licence No. 123'],
  footerColumns: [
    { title: '', links: [{ label: 'Home', url: 'https://example.travel/' }, { label: 'Privacy', url: 'https://example.travel/privacy/' }] },
    { title: 'Conditions', links: [{ label: '- Package tours', url: 'https://example.travel/offer/' }] },
  ],
  footerOffices: [
    { label: 'Head office', lines: ['〒100-0001', 'Tokyo 1-2-3', 'TEL：03-0000-0000 FAX：03-0000-0001'] },
    { label: 'Cairo', lines: ['Cairo', '1 Nile St'] },
  ],
  footerBadges: [{ imageUrl: 'https://example.travel/img/badge.png', lines: ['Member of', 'Travel Association'], url: 'https://association.example/' }],
  copyright: 'Copyright © 2016-{year} Example All Rights Reserved.',
  bar: { enabled: true, phones: [{ label: 'Tokyo', number: '03-0000-0000' }, { label: 'Osaka', number: '06-0000-0000' }], note: 'Open 10:00-17:00', contactLabel: 'Contact us', pageTopImageUrl: 'https://example.travel/img/top.png' },
  floatingLink: { imageUrl: 'https://example.travel/img/search.png', url: 'https://example.travel/search' },
}

describe('the website footer', () => {
  it('keeps every footer part as entered', () => {
    const s = sanitizePublicPageStyle(FULL)
    expect(s.footerColumns).toEqual(FULL.footerColumns)
    expect(s.footerOffices).toEqual(FULL.footerOffices)
    expect(s.footerBadges).toEqual(FULL.footerBadges)
    expect(s.bar).toEqual(FULL.bar)
    expect(s.floatingLink).toEqual(FULL.floatingLink)
  })

  it('drops unsafe or empty parts: a javascript: badge link, a phone with no digits, a half floating button', () => {
    const s = sanitizePublicPageStyle({
      footerBadges: [{ imageUrl: 'https://x.example/a.png', lines: ['A'], url: 'javascript:alert(1)' }, { imageUrl: '', lines: [] }],
      bar: { enabled: true, phones: [{ label: 'Tokyo', number: 'call us' }] },
      floatingLink: { imageUrl: 'https://x.example/s.png', url: '' },
    })
    expect(s.footerBadges).toEqual([{ imageUrl: 'https://x.example/a.png', lines: ['A'], url: '' }])
    expect(s.bar.phones).toEqual([])
    expect(s.floatingLink).toEqual({ imageUrl: '', url: '' })
  })

  it('a style saved before the footer fields existed reads with them empty and the bar off', () => {
    const s = sanitizePublicPageStyle({ navBg: '#002d52', links: [{ label: 'Home', url: 'https://example.travel/' }] })
    expect(s.footerColumns).toEqual([])
    expect(s.footerOffices).toEqual([])
    expect(s.bar.enabled).toBe(false)
  })

  it('copyright: {year} is this year; empty = the company name', () => {
    const s = sanitizePublicPageStyle(FULL)
    expect(copyrightLine(s, 'Example', new Date('2031-05-01'))).toBe('Copyright © 2016-2031 Example All Rights Reserved.')
    expect(copyrightLine(sanitizePublicPageStyle({}), 'Example')).toBe('Copyright © Example All Rights Reserved.')
    expect(copyrightLine(sanitizePublicPageStyle({}), '')).toBe('')
  })

  it("the Settings card's text form round-trips every list unchanged", () => {
    const s = sanitizePublicPageStyle(FULL)
    const back = sanitizePublicPageStyle({ ...s, ...styleFromFooterText(footerTextOf(s), s.bar) })
    expect(back).toEqual(s)
  })
})

// Operator 2026-11-29: the order form shows the company's privacy policy in
// full above 「同意する」, as its own website form does.
describe('privacyText', () => {
  it('keeps line breaks, folds runs of blank lines, trims each line, drops control characters', () => {
    const s = sanitizePublicPageStyle({ privacyText: '  First line  \r\n\r\n\r\n\r\n■Heading\u0007\n  Body　\n' })
    expect(s.privacyText).toBe('First line\n\n■Heading\nBody')
  })
  it('is capped, and anything that is not text reads as empty', () => {
    expect(sanitizePublicPageStyle({ privacyText: 'x'.repeat(9000) }).privacyText).toHaveLength(8000)
    expect(sanitizePublicPageStyle({ privacyText: 42 }).privacyText).toBe('')
    expect(sanitizePublicPageStyle({}).privacyText).toBe('')
  })
})

// Operator 2026-12-03: the order page's header must match the website's
// exactly — the name line under the logo, the two-line message, menu labels
// broken as the website breaks them, drop-downs, and the breadcrumb.
import { submenuToText, textToSubmenu, crumbsToText, textToCrumbs } from '@/lib/public-page-style-text'

describe('the website header', () => {
  it('menu labels keep their line breaks (at most three lines)', () => {
    const s = sanitizePublicPageStyle({ links: [{ label: 'Tours from\n&\nday trips\nextra', url: 'https://x.example/a' }] })
    expect(s.links[0].label).toBe('Tours from\n&\nday trips')
  })

  it('an item may open a drop-down instead of a page; one with neither is dropped', () => {
    const s = sanitizePublicPageStyle({
      links: [
        { label: 'Search', url: '', submenu: [[{ label: 'Popular', url: 'https://x.example/p' }], [{ label: 'From Tokyo', url: 'https://x.example/t' }, { label: 'Bad', url: 'javascript:1' }]] },
        { label: 'Nothing', url: '' },
      ],
    })
    expect(s.links).toEqual([{ label: 'Search', url: '', submenu: [[{ label: 'Popular', url: 'https://x.example/p' }], [{ label: 'From Tokyo', url: 'https://x.example/t' }]] }])
  })

  it('name line, two-line message and breadcrumb (last step without a link)', () => {
    const s = sanitizePublicPageStyle({
      headerNameLine: 'Example Travel | Example Ltd',
      headerTagline: 'First line\nSecond line\n\nThird\nFourth',
      breadcrumb: [{ label: 'Home', url: 'https://x.example/' }, { label: 'Enquiry', url: '' }, { label: '' }],
    })
    expect(s.headerNameLine).toBe('Example Travel | Example Ltd')
    expect(s.headerTagline).toBe('First line\nSecond line\nThird')
    expect(s.breadcrumb).toEqual([{ label: 'Home', url: 'https://x.example/' }, { label: 'Enquiry', url: '' }])
  })

  it("the Settings card's text for drop-downs and the breadcrumb round-trips", () => {
    const sub = [[{ label: 'A', url: 'https://x.example/a' }, { label: 'B', url: 'https://x.example/b' }], [{ label: 'C', url: 'https://x.example/c' }]]
    expect(textToSubmenu(submenuToText(sub))).toEqual(sub)
    const crumbs = [{ label: 'Home', url: 'https://x.example/' }, { label: 'Enquiry', url: '' }]
    expect(textToCrumbs(crumbsToText(crumbs))).toEqual(crumbs)
  })
})
