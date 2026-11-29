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
import { textOn } from '@/lib/public-page-style'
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

      <footer style={{ background: style.navBg, color: navText }} className="text-sm">
        <div className="max-w-[1140px] mx-auto px-4 py-8 grid gap-8 md:grid-cols-[minmax(0,220px)_1fr]">
          {style.links.length > 0 && (
            <ul className="grid grid-cols-2 md:grid-cols-1 gap-y-2 gap-x-4 font-semibold">
              {style.links.map((l, i) => <li key={i}><a href={l.url} className="hover:underline">{l.label}</a></li>)}
            </ul>
          )}
          <div className="space-y-4 md:col-start-2">
            <Logo className="h-10 w-auto" />
            {frame.offices.length > 0 && (
              <ul className="grid gap-4 sm:grid-cols-2 text-xs leading-relaxed">
                {frame.offices.map((o, i) => (
                  <li key={i}>
                    {o.label && <p className="font-semibold underline underline-offset-2">{o.label}</p>}
                    {o.postalCode && <p>〒{o.postalCode.replace(/^〒/, '')}</p>}
                    {o.address && <p>{o.address}</p>}
                    {(o.tel || o.fax) && <p>{o.tel && `TEL：${o.tel}`}{o.tel && o.fax && ' '}{o.fax && `FAX：${o.fax}`}</p>}
                  </li>
                ))}
              </ul>
            )}
            {style.footerLines.length > 0 && (
              <ul className="text-xs leading-relaxed opacity-90">
                {style.footerLines.map((l, i) => <li key={i}>{l}</li>)}
              </ul>
            )}
          </div>
        </div>
        {frame.name && (
          <p className="text-center text-xs py-3" style={{ background: style.headerBg, color: textOn(style.headerBg) }}>
            Copyright © {frame.name} All Rights Reserved.
          </p>
        )}
      </footer>
    </div>
  )
}
