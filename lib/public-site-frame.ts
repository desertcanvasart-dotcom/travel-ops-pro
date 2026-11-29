// ============================================
// The company's website frame for a public page — read once, on the server
// ============================================
// What /order needs to look like the website it was opened from: the
// company's identity (name, logo, tagline, phone, website, offices — the
// Company profile's own columns) and its page look (public_page_style,
// lib/public-page-style.ts). The org is the install's default company, the
// same one /api/public/order-form files the order under.
//
// Never throws: a page that cannot read its frame still shows the form, in
// the neutral look. Blank beats fake — a missing value is left out, never
// filled with somebody else's.

import { cache } from 'react'
import { customerFacingOrgName } from '@/lib/org-name'
import { DEFAULT_PUBLIC_PAGE_STYLE, safeUrl, sanitizePublicPageStyle, type PublicPageStyle } from '@/lib/public-page-style'

export interface FrameOffice {
  label: string
  postalCode: string
  address: string
  tel: string
  fax: string
}

export interface PublicSiteFrame {
  name: string
  tagline: string
  logoUrl: string
  phone: string
  website: string
  offices: FrameOffice[]
  style: PublicPageStyle
}

export const EMPTY_FRAME: PublicSiteFrame = {
  name: '', tagline: '', logoUrl: '', phone: '', website: '', offices: [], style: DEFAULT_PUBLIC_PAGE_STYLE,
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** The frame from an organizations row (pure, for tests). */
export function frameFromOrgRow(row: Record<string, unknown> | null | undefined): PublicSiteFrame {
  if (!row) return EMPTY_FRAME
  const offices: FrameOffice[] = (Array.isArray(row.offices) ? row.offices : [])
    .slice(0, 10)
    .map(o => {
      const r = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>
      return { label: str(r.label), postalCode: str(r.postal_code), address: str(r.address), tel: str(r.tel), fax: str(r.fax) }
    })
    .filter(o => o.address || o.tel)
  return {
    name: customerFacingOrgName(str(row.name)),
    tagline: str(row.tagline, 160),
    logoUrl: safeUrl(row.logo_url),
    phone: str(row.company_phone, 40),
    website: safeUrl(row.company_website),
    offices,
    style: sanitizePublicPageStyle(row.public_page_style),
  }
}

const BASE = 'name, tagline, logo_url, company_phone, company_website, offices'

/** Once per request: the layout and its metadata share one read. */
export const loadPublicSiteFrame = cache(async (): Promise<PublicSiteFrame> => {
  try {
    // Imported here, not at the top: the client is built on import and needs
    // the database settings, which the pure helpers above must not.
    const { createServerClient } = await import('@/lib/supabase-server')
    const { getDefaultOrgId } = await import('@/lib/auth/default-org')
    const supabase = createServerClient()
    const orgId = await getDefaultOrgId(supabase)
    if (!orgId) return EMPTY_FRAME
    let { data, error } = await supabase.from('organizations').select(`${BASE}, public_page_style`).eq('id', orgId).maybeSingle()
    // Before migration 20270127 the column is absent: the frame still has the
    // company's identity, in the neutral look.
    if (error) ({ data, error } = await supabase.from('organizations').select(BASE).eq('id', orgId).maybeSingle())
    if (error) {
      console.error('[public-site-frame] organization read failed:', error.message)
      return EMPTY_FRAME
    }
    return frameFromOrgRow(data as Record<string, unknown> | null)
  } catch (err) {
    console.error('[public-site-frame]', err)
    return EMPTY_FRAME
  }
})
