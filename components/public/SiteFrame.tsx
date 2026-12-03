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
import { ChevronRight, Mail, Phone } from 'lucide-react'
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

  const nameLine = style.headerNameLine || frame.name
  const tagline = style.headerTagline || frame.tagline
  // Footer link columns: the company's own, else the menu in one column
  // (labels on one line; drop-down parents that are no page are left out).
  const menuAsLinks = style.links.filter(l => l.url).map(l => ({ label: l.label.replace(/\n/g, ''), url: l.url }))
  const columns = style.footerColumns.length ? style.footerColumns : menuAsLinks.length ? [{ title: '', links: menuAsLinks }] : []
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
        <div className="max-w-[1140px] mx-auto px-4 pt-4 pb-3 md:pb-9 flex items-center gap-4 md:gap-6">
          <div className="relative min-w-0 shrink-0 md:mr-auto">
            {frame.website
              ? <a href={frame.website} className="inline-block"><Logo className="h-10 md:h-[42px] lg:h-[48px] w-auto" /></a>
              : <Logo className="h-10 md:h-[42px] lg:h-[48px] w-auto" />}
            {/* Under the logo without widening its column — it may run beneath the message, as on the website. */}
            {nameLine && <p className="hidden md:block absolute left-0 top-full mt-2 text-[13px] font-bold tracking-wide whitespace-nowrap">{nameLine}</p>}
          </div>
          {tagline && <p className="hidden md:block text-[13px] lg:text-[14px] leading-[150%] whitespace-pre shrink-0">{tagline}</p>}
          <div className="ml-auto md:ml-0 flex items-center gap-4 md:gap-5 shrink-0">
            {frame.phone && (
              <a href={telHref} className="text-center leading-tight" aria-label={frame.phone}>
                <span className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-full border" style={{ borderColor: headerText }}>
                  <Phone className="w-5 h-5" />
                </span>
                <span className="hidden md:block">
                  <span className="block text-[14px]">お電話でのお問合せ</span>
                  <span className="block text-[28px] lg:text-[33px] font-semibold tracking-wide leading-[1.2] whitespace-nowrap">{frame.phone}</span>
                  {style.hoursNote && <span className="block text-[11px] lg:text-[12px] whitespace-nowrap">{style.hoursNote}</span>}
                </span>
              </a>
            )}
            {style.contactLabel && (
              <a href={style.contactUrl} className="hidden sm:inline-flex items-center justify-center gap-2 px-4 lg:px-5 py-3.5 border text-[13px] lg:text-[14px] whitespace-nowrap hover:opacity-80" style={{ borderColor: headerText }}>
                <Mail className="w-[26px] h-[22px] shrink-0" strokeWidth={1.6} />{style.contactLabel}
              </a>
            )}
          </div>
        </div>
      </header>

      <div style={{ background: style.navBg, borderTop: `4px solid ${style.accent}` }}>
        {style.links.length > 0 && (
          <nav aria-label="メニュー" className="relative max-w-[1140px] mx-auto">
            <ul className="flex overflow-x-auto md:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:border-r" style={{ color: navText, borderColor: '#fff' }}>
              {style.links.map((l, i) => {
                const firstSub = l.submenu?.[0]?.[0]?.url ?? ''
                const itemClass = 'flex items-center justify-center min-h-[48px] md:min-h-[66px] h-full px-3 md:px-2.5 py-2.5 text-[13px] lg:text-[14px] leading-[1.13] font-bold text-center whitespace-nowrap md:whitespace-pre transition-colors hover:bg-white hover:text-[#1e1e1e] focus:bg-white focus:text-[#1e1e1e] focus:outline-none'
                return (
                  <li key={i} className="group md:flex-1 md:basis-0 border-l border-white shrink-0">
                    {l.url
                      ? <a href={l.url} className={itemClass}>{l.label}</a>
                      : (
                        <>
                          {/* Phone: the sideways menu has no room for a drop-down — go to its first link. */}
                          <a href={firstSub} className={`${itemClass} md:hidden`}>{l.label.replace(/\n/g, '')}</a>
                          <button type="button" aria-haspopup="true" className={`${itemClass} hidden md:flex w-full`}>{l.label}</button>
                        </>
                      )}
                    {l.submenu && (
                      <div className="hidden md:group-hover:block md:group-focus-within:block absolute left-0 right-0 top-full z-40 px-4 py-5" style={{ background: style.navBg }}>
                        {l.submenu.map((group, g) => (
                          <ul key={g} className={`grid gap-2 ${group.length <= 4 ? 'grid-cols-4' : 'grid-cols-3'} ${g > 0 ? 'mt-5 pt-5 border-t-2 border-white' : ''}`}>
                            {group.map((s, j) => (
                              <li key={j}>
                                <a href={s.url} className="relative block bg-white rounded-[5px] px-3 py-2.5 pr-7 text-[15px] hover:opacity-90" style={{ color: style.navBg }}>
                                  {s.label}
                                  <ChevronRight className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4" strokeWidth={2.5} />
                                </a>
                              </li>
                            ))}
                          </ul>
                        ))}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </nav>
        )}
      </div>

      <main className="flex-1">
        <div className="max-w-[1140px] mx-auto bg-white min-h-full">
          {style.breadcrumb.length > 0 && (
            <nav aria-label="パンくずリスト" className="flex flex-wrap justify-end gap-x-2 px-4 pt-3 text-[13px] text-gray-800">
              {style.breadcrumb.map((c, i) => (
                <span key={i} className="inline-flex items-center gap-2">
                  {i > 0 && <span aria-hidden="true">＞</span>}
                  {c.url && i < style.breadcrumb.length - 1
                    ? <a href={c.url} className="text-[#1a5fb4] underline">{c.label}</a>
                    : <span>{c.label}</span>}
                </span>
              ))}
            </nav>
          )}
          {children}
        </div>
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
