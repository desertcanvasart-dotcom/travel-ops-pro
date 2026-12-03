'use client'

// ============================================
// Settings › Company › Public order page look
// ============================================
// The order form customers reach from the company's own website (/order)
// wears that website's frame: header colours, menu, footer. This card is
// where the company sets it (organizations.public_page_style, migration
// 20270127; shaped by lib/public-page-style.ts). The company's name, logo,
// tagline, phone and offices come from the Company profile card above —
// they are not asked for twice.

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ExternalLink, Loader2, Palette, Plus, Trash2 } from 'lucide-react'
import { useRole } from '@/hooks/useRole'
import {
  DEFAULT_PUBLIC_PAGE_STYLE, MAX_LINKS, sanitizePublicPageStyle, textOn,
  type PublicPageStyle,
} from '@/lib/public-page-style'
import { crumbsToText, footerTextOf, styleFromFooterText, submenuToText, textToCrumbs, textToSubmenu, type FooterText } from '@/lib/public-page-style-text'

const field = 'w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#647C47] focus:border-[#647C47] outline-none disabled:bg-gray-50'

export default function PublicPageStyleCard() {
  const t = useTranslations('settings.publicPage')
  const { isAdmin } = useRole()
  const readOnly = !isAdmin
  const [style, setStyle] = useState<PublicPageStyle>(DEFAULT_PUBLIC_PAGE_STYLE)
  const [footerText, setFooterText] = useState('')
  const [ft, setFt] = useState<FooterText>(footerTextOf(DEFAULT_PUBLIC_PAGE_STYLE))
  // Each menu item's drop-down, and the breadcrumb, edited as text.
  const [subText, setSubText] = useState<string[]>([])
  const [crumbText, setCrumbText] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/organization/branding')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      const s = sanitizePublicPageStyle(data.data?.public_page_style)
      setStyle(s)
      setFooterText(s.footerLines.join('\n'))
      setFt(footerTextOf(s))
      setSubText(s.links.map(l => submenuToText(l.submenu)))
      setCrumbText(crumbsToText(s.breadcrumb))
      // The column is added by migration 20270127; until then the API leaves it out.
      setPending(!('public_page_style' in (data.data ?? {})))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('loadFailed'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => { load() }, [load])

  const set = <K extends keyof PublicPageStyle>(k: K, v: PublicPageStyle[K]) => {
    setSaved(false)
    setStyle(prev => ({ ...prev, [k]: v }))
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const body = {
        public_page_style: {
          ...style,
          footerLines: footerText.split('\n'),
          ...styleFromFooterText(ft, style.bar),
          links: style.links.map((l, i) => ({ label: l.label, url: l.url, submenu: textToSubmenu(subText[i] ?? '') })),
          breadcrumb: textToCrumbs(crumbText),
        },
      }
      const res = await fetch('/api/organization/branding', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok || !data.success) throw new Error(data.error || t('saveFailed'))
      if (data.contractTermsPending) {
        setPending(true)
        throw new Error(t('pendingMigration'))
      }
      setSaved(true)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 text-sm text-gray-500 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />{t('loading')}
      </div>
    )
  }

  const colours: Array<[keyof PublicPageStyle, string]> = [
    ['headerBg', t('headerBg')],
    ['accent', t('accent')],
    ['navBg', t('navBg')],
    ['buttonBg', t('buttonBg')],
  ]

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-5" data-testid="public-page-style-card">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-lg bg-[#647C47]/10 flex items-center justify-center flex-shrink-0">
          <Palette className="w-6 h-6 text-[#647C47]" />
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-gray-900 mb-1">{t('title')}</h3>
          <p className="text-sm text-gray-600">{t('subtitle')}</p>
          <a href="/order" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 mt-2 text-sm text-[#647C47] font-medium hover:underline">
            <ExternalLink className="w-4 h-4" />{t('openPage')}
          </a>
        </div>
      </div>

      {pending && <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">{t('pendingMigration')}</p>}

      {/* A miniature of the frame, so a colour is judged in place. */}
      <div className="rounded-lg overflow-hidden border border-gray-200 text-[11px]" aria-hidden="true">
        <div className="px-3 py-2" style={{ background: style.headerBg, color: textOn(style.headerBg) }}>{t('previewHeader')}</div>
        <div style={{ height: 3, background: style.accent }} />
        <div className="px-3 py-1.5 flex gap-4" style={{ background: style.navBg, color: textOn(style.navBg) }}>
          {(style.links.length ? style.links.slice(0, 4).map(l => l.label) : [t('previewMenu')]).map((l, i) => <span key={i}>{l}</span>)}
        </div>
        <div className="px-3 py-3 bg-white flex justify-center">
          <span className="px-4 py-1 rounded-md" style={{ background: style.buttonBg, color: textOn(style.buttonBg) }}>{t('previewButton')}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {colours.map(([k, label]) => (
          <label key={k} className="text-sm">
            <span className="block text-gray-700 mb-1">{label}</span>
            <span className="flex items-center gap-2">
              <input type="color" disabled={readOnly} value={style[k] as string} onChange={e => set(k, e.target.value)} className="h-9 w-12 rounded border border-gray-300" aria-label={label} />
              <input type="text" disabled={readOnly} value={style[k] as string} onChange={e => set(k, e.target.value)} className={`${field} font-mono`} maxLength={7} aria-label={`${label} (hex)`} />
            </span>
          </label>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="text-sm sm:col-span-2">
          <span className="block text-gray-700 mb-1">{t('headerLogoUrl')}</span>
          <input type="url" disabled={readOnly} value={style.headerLogoUrl} onChange={e => set('headerLogoUrl', e.target.value)} placeholder="https://…" className={field} />
          <span className="block text-xs text-gray-500 mt-1">{t('headerLogoHelp')}</span>
        </label>
        <label className="text-sm">
          <span className="block text-gray-700 mb-1">{t('headerNameLine')}</span>
          <input type="text" disabled={readOnly} value={style.headerNameLine} onChange={e => set('headerNameLine', e.target.value)} maxLength={120} className={field} />
        </label>
        <label className="text-sm">
          <span className="block text-gray-700 mb-1">{t('headerTagline')}</span>
          <textarea disabled={readOnly} value={style.headerTagline} onChange={e => set('headerTagline', e.target.value)} rows={2} maxLength={200} className={`${field} text-xs`} />
        </label>
        <label className="text-sm sm:col-span-2">
          <span className="block text-gray-700 mb-1">{t('breadcrumb')}</span>
          <textarea disabled={readOnly} value={crumbText} onChange={e => { setSaved(false); setCrumbText(e.target.value) }} rows={3} placeholder={t('breadcrumbPlaceholder')} className={`${field} font-mono text-xs`} />
        </label>
        <label className="text-sm">
          <span className="block text-gray-700 mb-1">{t('hoursNote')}</span>
          <input type="text" disabled={readOnly} value={style.hoursNote} onChange={e => set('hoursNote', e.target.value)} className={field} maxLength={80} />
        </label>
        <label className="text-sm">
          <span className="block text-gray-700 mb-1">{t('privacyUrl')}</span>
          <input type="url" disabled={readOnly} value={style.privacyUrl} onChange={e => set('privacyUrl', e.target.value)} placeholder="https://…" className={field} />
        </label>
        <label className="text-sm">
          <span className="block text-gray-700 mb-1">{t('contactLabel')}</span>
          <input type="text" disabled={readOnly} value={style.contactLabel} onChange={e => set('contactLabel', e.target.value)} className={field} maxLength={30} />
        </label>
        <label className="text-sm">
          <span className="block text-gray-700 mb-1">{t('contactUrl')}</span>
          <input type="url" disabled={readOnly} value={style.contactUrl} onChange={e => set('contactUrl', e.target.value)} placeholder="https://…" className={field} />
        </label>
      </div>

      <label className="block text-sm">
        <span className="block text-gray-700 mb-1">{t('privacyText')}</span>
        <textarea disabled={readOnly} value={style.privacyText} onChange={e => set('privacyText', e.target.value)} rows={8} maxLength={8000} className={`${field} text-xs`} data-testid="privacy-text-input" />
        <span className="block text-xs text-gray-500 mt-1">{t('privacyTextHelp')}</span>
      </label>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm text-gray-700">{t('links')}</span>
          {!readOnly && style.links.length < MAX_LINKS && (
            <button type="button" onClick={() => { set('links', [...style.links, { label: '', url: '' }]); setSubText(p => [...p, '']) }} className="inline-flex items-center gap-1 text-sm text-[#647C47] font-medium">
              <Plus className="w-4 h-4" />{t('addLink')}
            </button>
          )}
        </div>
        {style.links.length === 0 && <p className="text-xs text-gray-500">{t('noLinks')}</p>}
        {style.links.length > 0 && <p className="text-xs text-gray-500">{t('linksHelp')}</p>}
        {style.links.map((l, i) => (
          <div key={i} className="border border-gray-100 rounded-lg p-2 space-y-2">
            <div className="grid grid-cols-[1fr_2fr_auto] gap-2 items-start">
              <textarea disabled={readOnly} value={l.label} placeholder={t('linkLabel')} rows={2} className={`${field} text-xs`}
                onChange={e => set('links', style.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} aria-label={`${t('linkLabel')} ${i + 1}`} />
              <input type="url" disabled={readOnly} value={l.url} placeholder={t('linkUrlOptional')} className={field}
                onChange={e => set('links', style.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} aria-label={`URL ${i + 1}`} />
              {!readOnly && (
                <button type="button" onClick={() => { set('links', style.links.filter((_, j) => j !== i)); setSubText(p => p.filter((_, j) => j !== i)) }} className="p-2 text-gray-400 hover:text-red-600" aria-label={`${t('remove')} ${i + 1}`}>
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
            <textarea disabled={readOnly} value={subText[i] ?? ''} rows={2} placeholder={t('submenuPlaceholder')} className={`${field} font-mono text-xs`}
              onChange={e => { setSaved(false); setSubText(p => { const n = [...p]; n[i] = e.target.value; return n }) }} aria-label={`${t('submenu')} ${i + 1}`} />
          </div>
        ))}
      </div>

      <label className="block text-sm">
        <span className="block text-gray-700 mb-1">{t('footerLines')}</span>
        <textarea disabled={readOnly} value={footerText} onChange={e => { setSaved(false); setFooterText(e.target.value) }} rows={4} className={field} />
        <span className="block text-xs text-gray-500 mt-1">{t('footerLinesHelp')}</span>
      </label>

      {/* ── Footer, as the website's ── */}
      <div className="border-t border-gray-200 pt-5 space-y-4">
        <div>
          <h4 className="text-sm font-semibold text-gray-900">{t('footerTitle')}</h4>
          <p className="text-xs text-gray-500 mt-0.5">{t('footerHelp')}</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {ft.columns.map((c, i) => (
            <div key={i} className="space-y-1.5">
              <input type="text" disabled={readOnly} value={c.title} placeholder={t('columnTitle', { n: i + 1 })} maxLength={40} className={field}
                onChange={e => { setSaved(false); setFt(p => ({ ...p, columns: p.columns.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })) }} aria-label={t('columnTitle', { n: i + 1 })} />
              <textarea disabled={readOnly} value={c.links} rows={6} placeholder={t('linksPlaceholder')} className={`${field} font-mono text-xs`}
                onChange={e => { setSaved(false); setFt(p => ({ ...p, columns: p.columns.map((x, j) => (j === i ? { ...x, links: e.target.value } : x)) })) }} aria-label={`${t('columnLinks')} ${i + 1}`} />
            </div>
          ))}
        </div>
        <label className="block text-sm">
          <span className="block text-gray-700 mb-1">{t('footerOffices')}</span>
          <textarea disabled={readOnly} value={ft.offices} rows={8} className={`${field} text-xs`} onChange={e => { setSaved(false); setFt(p => ({ ...p, offices: e.target.value })) }} />
          <span className="block text-xs text-gray-500 mt-1">{t('footerOfficesHelp')}</span>
        </label>
        <div className="space-y-2">
          <span className="block text-sm text-gray-700">{t('badges')}</span>
          {ft.badges.map((b, i) => (
            <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1.4fr] gap-2">
              <input type="url" disabled={readOnly} value={b.imageUrl} placeholder={t('badgeImage')} className={field} aria-label={`${t('badgeImage')} ${i + 1}`}
                onChange={e => { setSaved(false); setFt(p => ({ ...p, badges: p.badges.map((x, j) => (j === i ? { ...x, imageUrl: e.target.value } : x)) })) }} />
              <input type="url" disabled={readOnly} value={b.url} placeholder={t('badgeLink')} className={field} aria-label={`${t('badgeLink')} ${i + 1}`}
                onChange={e => { setSaved(false); setFt(p => ({ ...p, badges: p.badges.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })) }} />
              <textarea disabled={readOnly} value={b.lines} rows={2} placeholder={t('badgeText')} className={`${field} text-xs`} aria-label={`${t('badgeText')} ${i + 1}`}
                onChange={e => { setSaved(false); setFt(p => ({ ...p, badges: p.badges.map((x, j) => (j === i ? { ...x, lines: e.target.value } : x)) })) }} />
            </div>
          ))}
        </div>
        <label className="block text-sm">
          <span className="block text-gray-700 mb-1">{t('copyright')}</span>
          <input type="text" disabled={readOnly} value={style.copyright} onChange={e => set('copyright', e.target.value)} maxLength={120} placeholder="Copyright © 2016-{year} …" className={field} />
          <span className="block text-xs text-gray-500 mt-1">{t('copyrightHelp')}</span>
        </label>
      </div>

      {/* ── The contact bar fixed to the bottom, and floating buttons ── */}
      <div className="border-t border-gray-200 pt-5 space-y-4">
        <label className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          <input type="checkbox" disabled={readOnly} checked={style.bar.enabled} onChange={e => set('bar', { ...style.bar, enabled: e.target.checked })} className="w-4 h-4 accent-[#647C47]" />
          {t('barEnabled')}
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="text-sm">
            <span className="block text-gray-700 mb-1">{t('barPhones')}</span>
            <textarea disabled={readOnly} value={ft.phones} rows={3} placeholder={t('barPhonesPlaceholder')} className={`${field} font-mono text-xs`} onChange={e => { setSaved(false); setFt(p => ({ ...p, phones: e.target.value })) }} />
          </label>
          <div className="space-y-3">
            <label className="block text-sm">
              <span className="block text-gray-700 mb-1">{t('barNote')}</span>
              <input type="text" disabled={readOnly} value={style.bar.note} onChange={e => set('bar', { ...style.bar, note: e.target.value })} maxLength={80} className={field} />
            </label>
            <label className="block text-sm">
              <span className="block text-gray-700 mb-1">{t('barContactLabel')}</span>
              <input type="text" disabled={readOnly} value={style.bar.contactLabel} onChange={e => set('bar', { ...style.bar, contactLabel: e.target.value })} maxLength={30} className={field} />
            </label>
          </div>
          <label className="text-sm">
            <span className="block text-gray-700 mb-1">{t('pageTopImage')}</span>
            <input type="url" disabled={readOnly} value={style.bar.pageTopImageUrl} onChange={e => set('bar', { ...style.bar, pageTopImageUrl: e.target.value })} placeholder="https://…" className={field} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm">
              <span className="block text-gray-700 mb-1">{t('floatingImage')}</span>
              <input type="url" disabled={readOnly} value={style.floatingLink.imageUrl} onChange={e => set('floatingLink', { ...style.floatingLink, imageUrl: e.target.value })} placeholder="https://…" className={field} />
            </label>
            <label className="text-sm">
              <span className="block text-gray-700 mb-1">{t('floatingUrl')}</span>
              <input type="url" disabled={readOnly} value={style.floatingLink.url} onChange={e => set('floatingLink', { ...style.floatingLink, url: e.target.value })} placeholder="https://…" className={field} />
            </label>
          </div>
        </div>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}
      {!readOnly && (
        <div className="flex items-center gap-3">
          <button type="button" onClick={save} disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#647C47] rounded-lg hover:bg-[#4f6238] disabled:opacity-50">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}{t('save')}
          </button>
          {saved && <span className="text-sm text-green-700">{t('saved')}</span>}
        </div>
      )}
    </div>
  )
}

