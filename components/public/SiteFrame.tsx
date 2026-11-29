// ============================================
// The company's website frame around a public page (server component)
// ============================================
// Header (logo, tagline, phone and hours, contact button), the accent rule,
// the menu bar, and a footer with the menu, the offices and the small print —
// the shape a Japanese travel agency's site has, in the company's own colours
// and words (lib/public-site-frame). Nothing here names a company.
//
// The colours ride as CSS variables on the wrapper, so the page inside can use
// them too (--pp-accent for headings, --pp-button for its buttons).

import type { CSSProperties, ReactNode } from 'react'
import { Phone } from 'lucide-react'
import { copyrightLine, textOn } from '@/lib/public-page-style'
import FrameFloating from './FrameFloating'
import type { PublicSiteFrame } from '@/lib/public-site-frame'

const FONT = 'Arial, "Helvetica Neue", Helvetica, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, sans-serif'

export default function SiteFrame({ frame, children }: { frame: PublicSiteFrame; children: ReactNode }) {
  const { style } = frame
  const headerText = textOn(style.headerBg)
  const navText = textOn(style.navBg)
  const logo = style.headerLogoUrl || frame.logoUrl
  const telHref = frame.phone ? `tel:${frame.phone.replace(/[^\d+]/g, '')}` : ''
  const vars = {
    '--pp-header': style.headerBg,
    '--pp-accent': style.accent,
    '--pp-nav': style.navBg,
    '--pp-nav-text': navText,
    '--pp-button': style.buttonBg,
    '--pp-button-text': textOn(style.buttonBg),
    fontFamily: FONT,
    background: style.headerBg,
  } as CSSProperties

  const Logo = ({ className }: { className: string }) => (
    logo
      // eslint-disable-next-line @next/next/no-img-element -- an operator-supplied URL on another host
      ? <img src={logo} alt={frame.name || ''} className={className} />
      : frame.name ? <span className="text-xl font-bold">{frame.name}</span> : null
  )

  // Footer link columns: the company's own, else the menu in one column.
  const columns = style.footerColumns.length ? style.footerColumns : style.links.length ? [{ title: '', links: style.links }] : []
  // Offices as the footer prints them, else the company profile's offices.
  const offices = style.footerOffices.length
    ? style.footerOffices
    : frame.offices.map(o => ({
      label: o.label,
      lines: [
        o.postalCode ? `〒${o.postalCode.replace(/^〒/, '')}` : '',
        o.address,
        [o.tel && `TEL：${o.tel}`, o.fax && `FAX：${o.fax}`].filter(Boolean).join(' '),
      ].filter(Boolean),
    }))
  // The grid the website's footer has: the logo with its registration line,
  // then each office, then the badges — two to a row, rows divided.
  const cells: ReactNode[] = []
  if (logo || frame.name || style.footerLines.length) {
    cells.push(
      <>
        <Logo className="h-14 w-auto" />
        {style.footerLines.map((l, i) => <p key={i} className="mt-1.5">{l}</p>)}
      </>
    )
  }
  for (const o of offices) {
    cells.push(
      <>
        {o.label && <p className="mb-1"><span className="text-base border-b border-white">{o.label}</span></p>}
        {o.lines.map((l, i) => <p key={i}>{l}</p>)}
      </>
    )
  }
  for (const b of style.footerBadges) {
    const body = (
      <span className="flex items-start gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- operator-supplied image on another host */}
        {b.imageUrl && <img src={b.imageUrl} alt="" className="h-[86px] w-auto bg-white shrink-0" />}
        <span>{b.lines.map((l, i) => <span key={i} className="block">{l}</span>)}</span>
      </span>
    )
    cells.push(b.url ? <a href={b.url} target="_blank" rel="noopener noreferrer">{body}</a> : body)
  }
  const rows: ReactNode[][] = []
  for (let i = 0; i < cells.length; i += 2) rows.push(cells.slice(i, i + 2))
  const copyright = copyrightLine(style, frame.name)

  return (
    <div style={vars} className="min-h-screen flex flex-col" data-testid="site-frame">
      <header style={{ color: headerText }}>
        <div className="max-w-[1140px] mx-auto px-4 py-3 flex items-center gap-4 md:gap-8">
          <div className="min-w-0">
            {frame.website
              ? <a href={frame.website} className="inline-block"><Logo className="h-10 md:h-14 w-auto" /></a>
              : <Logo className="h-10 md:h-14 w-auto" />}
            {frame.name && <p className="hidden md:block text-xs mt-1 opacity-90">{frame.name}</p>}
          </div>
          {frame.tagline && <p className="hidden lg:block text-sm leading-relaxed max-w-xs opacity-95">{frame.tagline}</p>}
          <div className="ml-auto flex items-center gap-4 md:gap-6">
            {frame.phone && (
              <a href={telHref} className="text-center leading-tight" aria-label={frame.phone}>
                <span className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-full border" style={{ borderColor: headerText }}>
                  <Phone className="w-5 h-5" />
                </span>
                <span className="hidden md:block">
                  <span className="block text-xs opacity-90">お電話でのお問合せ</span>
                  <span className="block text-3xl font-semibold tracking-wide">{frame.phone}</span>
                  {style.hoursNote && <span className="block text-xs opacity-90">{style.hoursNote}</span>}
                </span>
              </a>
            )}
            {style.contactLabel && (
              <a href={style.contactUrl} className="hidden sm:inline-flex items-center px-6 py-4 border text-sm font-medium hover:opacity-80" style={{ borderColor: headerText }}>
                {style.contactLabel}
              </a>
            )}
          </div>
        </div>
      </header>

      <div style={{ background: style.navBg, borderTop: `4px solid ${style.accent}` }}>
        {style.links.length > 0 && (
          <nav aria-label="メニュー" className="max-w-[1140px] mx-auto overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <ul className="flex min-w-max md:min-w-0" style={{ color: navText }}>
              {style.links.map((l, i) => (
                <li key={i} className="md:flex-1 border-l last:border-r" style={{ borderColor: 'rgba(255,255,255,0.6)' }}>
                  <a href={l.url} className="flex items-center justify-center h-12 md:h-16 px-4 text-xs md:text-sm font-semibold text-center whitespace-nowrap md:whitespace-normal hover:opacity-80">
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>

      <main className="flex-1">
        <div className="max-w-[1140px] mx-auto bg-white min-h-full">{children}</div>
      </main>

      <footer style={{ background: style.navBg, color: navText, marginBottom: style.bar.enabled ? 95 : 0 }}>
        <div className="max-w-[1140px] mx-auto px-4 pt-6 pb-8 flex flex-col md:flex-row gap-8">
          {columns.length > 0 && (
            <nav aria-label="サイトメニュー" className="flex gap-8 md:w-[36%] shrink-0">
              {columns.map((col, i) => (
                <ul key={i} className="space-y-2 text-[15px] font-bold">
                  {col.title && <li>{col.title}</li>}
                  {col.links.map((l, j) => <li key={j}><a href={l.url} className="hover:underline">{l.label}</a></li>)}
                </ul>
              ))}
            </nav>
          )}
          {cells.length > 0 && (
            <div className="flex-1 text-sm">
              {rows.map((row, i) => (
                <div key={i} className={`grid sm:grid-cols-2 gap-x-6 py-2.5 ${i < rows.length - 1 ? 'border-b-2 border-white' : ''}`}>
                  {row.map((cell, j) => <div key={j} className="my-2.5">{cell}</div>)}
                </div>
              ))}
            </div>
          )}
        </div>
        {copyright && (
          <p className="text-center text-[15px] py-4 px-2" style={{ background: style.headerBg, color: textOn(style.headerBg) }}>{copyright}</p>
        )}
      </footer>
      <FrameFloating style={style} logoUrl={logo} name={frame.name} contactUrl={style.contactUrl} />
    </div>
  )
}
