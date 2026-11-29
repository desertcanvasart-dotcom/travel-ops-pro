import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { Tip } from '../layout'

export default function WebsiteToursDocsPage() {
  return (
    <div>
      <nav className="flex items-center gap-2 text-sm text-gray-500 mb-6">
        <Link href="/docs" className="hover:text-primary-600 transition-colors">Docs</Link>
        <ChevronRight className="w-4 h-4" />
        <span className="text-gray-900 font-medium">Website Tours</span>
      </nav>

      <h1 className="text-3xl font-bold text-gray-900 mb-4">Website Tours</h1>
      <p className="text-gray-600 mb-4">
        Your own website is where each tour&apos;s day-by-day programme is written. <strong>Website Tours</strong> shows
        every tour on it as the app last read it, and what changed since. It lives under{' '}
        <strong>Products &rsaquo; Website tours</strong>. Admins and managers see it (the owner always does).
      </p>
      <p className="text-gray-600 mb-8">
        For now it only <strong>watches</strong>: nothing here changes a{' '}
        <Link href="/docs/tour-programs" className="text-primary-600 hover:underline">tour template</Link> or a trip.
      </p>

      <section className="mb-10">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">The nightly reading</h2>
        <ul className="list-disc list-inside space-y-2 text-gray-700">
          <li>Every night at 03:00 (Japan time) the app reads your website&apos;s tour list, then each tour page, one at a time with a pause between pages, so the website is never put under load. About 150 tours take some 13 minutes.</li>
          <li>Each page is read for its days (where the night is spent, the day&apos;s schedule, the ◎ sights, meals), the planned hotels and the notes (日程備考).</li>
          <li>A change is decided by what the page says, not by the page&apos;s 最終更新 date, which does not always move.</li>
          <li>Tours are followed by their <strong>tour code</strong>: the website may give a tour a new page number, and it stays the same tour here.</li>
          <li>Managers get <strong>one notice</strong> after the reading, only when a tour changed, is new, was withdrawn or could not be read.</li>
        </ul>
      </section>

      <section className="mb-10">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">Reading the screen</h2>
        <ul className="list-disc list-inside space-y-2 text-gray-700">
          <li><strong>Changed</strong>: the website&apos;s programme differs from the last reading. Open the tour to see each changed day <strong>before</strong> and <strong>now</strong>; lines that went are struck through, lines that came are highlighted. A change to a day&apos;s overnight, or a day added or removed, is marked <em>Days or overnights changed</em>: it changes what the tour costs.</li>
          <li><strong>Mark as seen</strong> when you have looked at a change.</li>
          <li><strong>New</strong>: a tour that appeared on the website recently. <strong>Withdrawn</strong>: the tour left the list, or its page says 「このツアーの掲載は終了しております」.</li>
          <li><strong>Could not read</strong>: the page did not answer, or had no day-by-day schedule (for example after a redesign). The last good reading is kept; nothing is emptied.</li>
          <li><strong>Read now</strong> reads that one tour&apos;s page again straight away — useful right after you edit it on the website.</li>
        </ul>
        <Tip>
          A place the app does not know as an overnight (a new hotel town, say) is listed under the tour as a problem rather
          than guessed. Tell your administrator so it can be added.
        </Tip>
      </section>
    </div>
  )
}
