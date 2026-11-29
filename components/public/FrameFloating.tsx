'use client'
// The parts of the company's website frame that float: the contact bar fixed
// to the bottom of the screen, the back-to-top button above it, and a button
// at the right edge (e.g. "search tours"). Like the website, they appear once
// the visitor has scrolled a little, and fade out again at the top.
import { useEffect, useState } from 'react'
import { ArrowUp, Mail, Phone } from 'lucide-react'
import type { PublicPageStyle } from '@/lib/public-page-style'

export default function FrameFloating({ style, logoUrl, name, contactUrl }: {
  style: PublicPageStyle
  logoUrl: string
  name: string
  contactUrl: string
}) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > 100)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const { bar, floatingLink } = style
  const fade = `transition-opacity duration-300 ${shown ? 'opacity-100' : 'opacity-0 pointer-events-none'}`
  const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`
  const contactLabel = bar.contactLabel || style.contactLabel
  const pageTop = (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="ページの先頭へ戻る"
      className="block"
    >
      {bar.pageTopImageUrl
        // eslint-disable-next-line @next/next/no-img-element -- operator-supplied image on their own host
        ? <img src={bar.pageTopImageUrl} alt="" className="w-[88px] md:w-[110px] h-auto" />
        : (
          <span className="flex flex-col items-center justify-center w-16 h-16 border-2 text-xs font-semibold" style={{ background: style.navBg, borderColor: style.accent, color: '#fff' }}>
            <ArrowUp className="w-5 h-5" />TOP
          </span>
        )}
    </button>
  )

  return (
    <>
      {floatingLink.url && (
        <a href={floatingLink.url} className={`fixed right-0 top-1/2 -translate-y-1/2 z-40 hidden md:block ${fade}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- operator-supplied image on their own host */}
          <img src={floatingLink.imageUrl} alt="" className="w-[110px] lg:w-[150px] h-auto" />
        </a>
      )}

      {bar.enabled ? (
        <div className={`fixed left-0 bottom-0 w-full z-50 ${fade}`} style={{ background: style.navBg, borderTop: `4px solid ${style.accent}`, color: '#fff' }} data-testid="frame-bar">
          <div className="relative max-w-[1140px] mx-auto">
            <div className="absolute right-2 md:right-0 bottom-full mb-3">{pageTop}</div>
            {/* Desktop: logo | numbers and hours | contact — one row, divided. */}
            <div className="hidden md:grid grid-cols-[minmax(0,240px)_1fr_minmax(0,300px)] items-stretch min-h-[80px]">
              <div className="flex items-center justify-center px-4 border-x border-white/80">
                {logoUrl
                  // eslint-disable-next-line @next/next/no-img-element -- operator-supplied URL on another host
                  ? <img src={logoUrl} alt={name} className="h-12 w-auto" />
                  : <span className="font-bold">{name}</span>}
              </div>
              <div className="flex flex-col justify-center px-6 border-r border-white/80">
                {bar.phones.length > 0 && (
                  <p className="flex flex-wrap items-baseline gap-x-6 border-b border-white/80 pb-1">
                    {bar.phones.map((p, i) => (
                      <span key={i} className="inline-flex items-baseline gap-2">
                        {p.label && <span className="text-lg">{p.label}</span>}
                        <span className="text-3xl font-bold tracking-wide">{p.number}</span>
                      </span>
                    ))}
                  </p>
                )}
                {bar.note && <p className="text-sm pt-1">{bar.note}</p>}
              </div>
              {contactLabel && contactUrl ? (
                <a href={contactUrl} className="flex items-center justify-center gap-3 px-4 border-r border-white/80 text-base font-semibold hover:opacity-80">
                  <Mail className="w-9 h-9" strokeWidth={1.5} />{contactLabel}
                </a>
              ) : <div className="border-r border-white/80" />}
            </div>
            {/* Phone: the numbers to tap and the contact button. */}
            <div className="md:hidden flex items-stretch text-sm">
              <div className="flex-1 grid gap-1 px-3 py-2">
                {bar.phones.map((p, i) => (
                  <a key={i} href={tel(p.number)} className="inline-flex items-center gap-2">
                    <Phone className="w-4 h-4" />{p.label && <span>{p.label}</span>}<span className="font-bold text-base">{p.number}</span>
                  </a>
                ))}
                {bar.note && <span className="text-[11px] opacity-90">{bar.note}</span>}
              </div>
              {contactLabel && contactUrl && (
                <a href={contactUrl} className="flex flex-col items-center justify-center gap-1 px-4 border-l border-white/80 text-xs font-semibold text-center">
                  <Mail className="w-6 h-6" strokeWidth={1.5} />{contactLabel}
                </a>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className={`fixed right-3 bottom-3 z-50 ${fade}`}>{pageTop}</div>
      )}
    </>
  )
}
