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
