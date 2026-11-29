// ============================================
// /order — inside the company's own website frame
// ============================================
// The customer arrives here from a "book" button on the company's website.
// The form wears that website's header, menu and footer (Settings → Company →
// Public order page look), so the journey never feels handed to someone else.
// Read per request: a change in Settings shows on the next visit.

import type { Metadata } from 'next'
import SiteFrame from '@/components/public/SiteFrame'
import { FrameInfoProvider } from '@/components/public/FrameContext'
import { loadPublicSiteFrame } from '@/lib/public-site-frame'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const frame = await loadPublicSiteFrame()
  const title = 'ツアー申込み・空席照会・お問い合わせ'
  return {
    title: frame.name ? `${title}｜${frame.name}` : title,
    robots: { index: false },
  }
}

export default async function OrderLayout({ children }: { children: React.ReactNode }) {
  const frame = await loadPublicSiteFrame()
  return (
    <SiteFrame frame={frame}>
      <FrameInfoProvider value={{ name: frame.name, phone: frame.phone, privacyUrl: frame.style.privacyUrl, privacyText: frame.style.privacyText }}>
        {children}
      </FrameInfoProvider>
    </SiteFrame>
  )
}
