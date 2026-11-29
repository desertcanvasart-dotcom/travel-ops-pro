// ============================================
// The scheduled-job vocabulary — RUNTIME CORE
// ============================================
// Plain JavaScript for the same reason as migrate-core.mjs: scripts/doctor.mjs
// is a bare node script and cannot import .ts. Two lists of job names is
// exactly how one of them stops matching what actually runs.
//
// EVERY cron route is here, not just the ones lib/cron/scheduler.ts schedules.
// That gap is the point. Measured 2026-08-29: eight routes exist under
// app/api/cron, and the in-process scheduler's registry names four. The other
// four are triggered by something outside this repository — refresh-exchange-
// rates demonstrably runs (production rates were fetched at 01:00 that day),
// but nothing here schedules it, and nothing in the app records that it ran.
//
// The only reason that could be established at all is that exchange rates
// happen to stamp `api_fetched_at` on the data they write. send-reminders,
// task-reminders and dispatch-scheduled-sends left no trace whatsoever: if
// they stopped a year ago, nothing in this product would say so.
//
// Listing all eight means a job that never runs is REPORTED as never having
// run, instead of being quietly absent from the report.

// 2026-09-23: the three external jobs (pg_cron in the production database) now
// run in-process, and dispatch-scheduled-sends was removed with the rest of the
// never-finished scheduled-sends feature (its table was never created in prod).
// Every job below is now scheduled by lib/cron/scheduler.ts.

/** Every scheduled job in this product, exactly once. */
export const JOB_NAMES = [
  'rate-change-digest',
  'process-agent-memory',
  'data-invariants',
  'purge-traveller-documents',
  'refresh-exchange-rates',
  'send-reminders',
  'task-reminders',
  'gmail-sync',
  'survey-invites',
  'copilot-drafts',
  'release-expired-holds',
  // Emails scheduled to send later (2026-10-15).
  'send-scheduled-emails',
  // The company website's tours, read nightly (2026-11-29).
  'website-tours',
]

/** The subset lib/cron/scheduler.ts actually schedules in-process. Anything
 *  outside this set depends on a caller this repository does not control. */
export const SCHEDULED_IN_PROCESS = [
  'rate-change-digest',
  'process-agent-memory',
  'data-invariants',
  'purge-traveller-documents',
  'gmail-sync',
  'survey-invites',
  // Moved in from a pg_cron job in the production database (2026-09-23).
  'refresh-exchange-rates',
  'send-reminders',
  'task-reminders',
  // Copilot drafts, written on the server since 2026-10-13 (they were written
  // only while someone had the Copilot screen open).
  'copilot-drafts',
  // Seat holds of quotes past their valid-until date (2026-10-13): a quote is
  // never stored as expired, so nothing else released them.
  'release-expired-holds',
  'send-scheduled-emails',
  // The itinerary reader's nightly round (2026-11-29), watch only.
  'website-tours',
]
