// ============================================
// API: /api/website-tours — the company website's tours, as last read
// ============================================
// GET  managers: every tour the nightly round has read (lib/website/
//      tours-round), newest change first, with the programme it feeds when
//      linked. Watch only (itinerary reader phase 1).
import { NextResponse } from 'next/server'
import { getCurrentOrgId, noOrgResponse, requireRole } from '@/lib/auth/current-org'
import { createServerClient } from '@/lib/supabase-server'
import type { StoredContent } from '@/lib/website/tours-round'

export const dynamic = 'force-dynamic'

export async function GET() {
  const denied = await requireRole(['admin', 'manager'])
  if (denied) return denied
  const orgId = await getCurrentOrgId()
  if (!orgId) return noOrgResponse()
  const db = createServerClient()
  const { data, error } = await db
    .from('website_tours')
    .select('id, tour_code, page_id, page_url, title, withdrawn, listed, content, changed_at, change_seen, read_error, read_failed_at, problems, last_read_at, first_seen_at, template_id, tour_templates(template_code, template_name)')
    .eq('org_id', orgId)
    .order('tour_code')
  if (error) {
    // Before migration 20270128 the table does not exist yet.
    const missing = error.code === '42P01' || /website_tours/.test(error.message ?? '')
    return NextResponse.json({ success: false, pending: missing, error: missing ? 'Not set up yet' : 'Could not load the website tours' }, { status: missing ? 200 : 500 })
  }
  const tours = (data ?? []).map(r => {
    const content = r.content as StoredContent | null
    const tpl = r.tour_templates as unknown as { template_code: string; template_name: string } | null
    return {
      id: r.id,
      code: r.tour_code,
      title: r.title,
      pageUrl: r.page_url,
      withdrawn: r.withdrawn,
      listed: r.listed,
      days: content?.itinerary.days.length ?? 0,
      changedAt: r.changed_at,
      changeSeen: r.change_seen,
      readError: r.read_error,
      problems: Array.isArray(r.problems) ? (r.problems as string[]).length : 0,
      lastReadAt: r.last_read_at,
      firstSeenAt: r.first_seen_at,
      programme: tpl ? { code: tpl.template_code, name: tpl.template_name } : null,
    }
  })
  return NextResponse.json({ success: true, tours })
}
