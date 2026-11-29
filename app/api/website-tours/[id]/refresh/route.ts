// ============================================
// API: /api/website-tours/[id]/refresh — read one tour page now
// ============================================
// POST managers: read this tour's page once, now, and store it as the nightly
//      round would (lib/website/tours-round planWrite) — for "did my edit on
//      the website come through?". One page, one request.
import { NextRequest, NextResponse } from 'next/server'
import { getCurrentOrgId, noOrgResponse, requireRole } from '@/lib/auth/current-org'
import { createServerClient } from '@/lib/supabase-server'
import { websiteOrigin } from '@/lib/intake/website-page'
import { planWrite, readTourPage, type WebsiteTourRow } from '@/lib/website/tours-round'

export const dynamic = 'force-dynamic'

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireRole(['admin', 'manager'])
  if (denied) return denied
  const orgId = await getCurrentOrgId()
  if (!orgId) return noOrgResponse()
  const origin = websiteOrigin()
  if (!origin) return NextResponse.json({ success: false, error: 'No website is configured' }, { status: 400 })
  const { id } = await params
  const db = createServerClient()
  const { data: row } = await db
    .from('website_tours')
    .select('id, tour_code, page_id, page_url, title, withdrawn, listed, content, content_hash')
    .eq('org_id', orgId).eq('id', id).maybeSingle()
  if (!row) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 })
  if (!row.page_id) return NextResponse.json({ success: false, error: 'This tour has no page on record' }, { status: 400 })
  const read = await readTourPage(row.page_id, { origin })
  if (!read) return NextResponse.json({ success: false, error: 'The website did not answer' }, { status: 502 })
  if (read.code && read.code !== row.tour_code) {
    return NextResponse.json({ success: false, error: `That page now shows tour ${read.code}. The nightly reading will sort it out.` }, { status: 409 })
  }
  const plan = planWrite(row as WebsiteTourRow, { ...read, code: row.tour_code }, new Date().toISOString())
  const { error } = await db.from('website_tours').update(plan.patch).eq('org_id', orgId).eq('id', id)
  if (error) return NextResponse.json({ success: false, error: 'Could not save' }, { status: 500 })
  return NextResponse.json({ success: true, outcome: plan.outcome })
}
