// ============================================
// API: /api/cron/website-tours — read the company website's tours, nightly
// ============================================
// Phase 1 of the itinerary reader (operator, 2026-11-29): WATCH ONLY. Every
// tour page on the website is read one at a time, a few seconds apart, and
// what it says is kept in website_tours (lib/website/tours-round). Nothing is
// written into a programme. The company's managers get ONE notice for the
// round, only when something changed, appeared, was withdrawn or could not be
// read — and once after the very first reading.
//
// Runs at 18:00 UTC = 03:00 in Japan (lib/cron/scheduler.ts), quiet for the
// website. About 150 pages × 5 s ≈ 13 minutes. The website is the install's
// own (ORDER_WEBSITE_ORIGIN) and belongs to its default company; with no
// website configured the job does nothing.
//
// Auth: lib/cron/auth (fails closed).

import { NextRequest, NextResponse } from 'next/server'
import { cronAuthorized } from '@/lib/cron/auth'
import { withJobRun, jobRunHeaders } from '@/lib/support/job-runs'
import { createServerClient } from '@/lib/supabase-server'
import { getDefaultOrgId } from '@/lib/auth/default-org'
import { notifyOrgManagers } from '@/lib/notify-managers'
import { websiteOrigin } from '@/lib/intake/website-page'
import { roundNotice, runRound, type RoundStore, type WebsiteTourRow } from '@/lib/website/tours-round'

export const dynamic = 'force-dynamic'

async function getHandler(request: NextRequest) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const origin = websiteOrigin()
  if (!origin) return NextResponse.json({ ok: true, skipped: 'no website configured (ORDER_WEBSITE_ORIGIN)' })

  const db = createServerClient()
  const orgId = await getDefaultOrgId(db)
  if (!orgId) {
    return NextResponse.json({ ok: false, error: 'no company' }, { headers: jobRunHeaders('failed', 'no default organization') })
  }

  const store: RoundStore = {
    async load() {
      const { data, error } = await db
        .from('website_tours')
        .select('id, tour_code, page_id, page_url, title, withdrawn, listed, content, content_hash')
        .eq('org_id', orgId)
      if (error) throw new Error(error.message)
      return (data ?? []) as WebsiteTourRow[]
    },
    async insert(row) {
      const { error } = await db.from('website_tours').insert({ ...row, org_id: orgId })
      if (error) console.error('[website-tours] insert failed:', row.tour_code, error.message)
    },
    async update(id, patch) {
      const { error } = await db.from('website_tours').update(patch).eq('id', id).eq('org_id', orgId)
      if (error) console.error('[website-tours] update failed:', id, error.message)
    },
  }

  let summary
  try {
    summary = await runRound(store, { origin })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ ok: false, error: msg }, { headers: jobRunHeaders('failed', msg) })
  }
  if (!summary) {
    return NextResponse.json({ ok: false, error: 'tour list not readable' }, { headers: jobRunHeaders('failed', 'the website tour list did not answer') })
  }

  const notice = roundNotice(summary)
  if (notice) {
    await notifyOrgManagers(db, orgId, { ...notice, link: '/tours/website', type: 'website_tours' })
  }
  return NextResponse.json({
    ok: true,
    listed: summary.listed, read: summary.read, new: summary.new, changed: summary.changed,
    structural: summary.structural, withdrawn: summary.withdrawn, unreadable: summary.unreadable, failed: summary.failed,
  })
}

export const GET = withJobRun('website-tours', () => createServerClient(), getHandler)
