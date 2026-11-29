import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { Tip } from '../layout'

export default function AiConnectionsDocsPage() {
  return (
    <div>
      <nav className="flex items-center gap-2 text-sm text-gray-500 mb-6">
        <Link href="/docs" className="hover:text-primary-600 transition-colors">Docs</Link>
        <ChevronRight className="w-4 h-4" />
        <span className="text-gray-900 font-medium">AI Connections</span>
      </nav>

      <h1 className="text-3xl font-bold text-gray-900 mb-4">AI Connections</h1>
      <p className="text-gray-600 mb-4">
        You can connect your own AI assistant — for example Claude, as a <strong>custom connector</strong> — to the system,
        so it can look things up for you: a booking, its travellers and payments, departures and seats, a quote, a client,
        open tasks. It works through MCP (the Model Context Protocol), at <code>https://&lt;your system&gt;/api/mcp</code>.
      </p>
      <p className="text-gray-600 mb-8">
        For now the access is <strong>read only</strong>: an assistant can never change, delete or send anything, and never
        sees passport numbers or medical notes.
      </p>

      <section className="mb-10">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">Connecting</h2>
        <ol className="list-decimal list-inside space-y-2 text-gray-700">
          <li>In your assistant&apos;s settings, add a custom connector with the address shown in <strong>Settings &rsaquo; AI connections</strong>.</li>
          <li>It sends you to this system: sign in with your usual login (and your two-step code).</li>
          <li>The approval page shows which app asks, for which company, with what access. Press <strong>Allow read-only access</strong>.</li>
          <li>Back in the assistant, ask it something — &ldquo;who am I connected as?&rdquo; is a good first test.</li>
        </ol>
        <p className="text-gray-600 mt-3">The owner, administrators and managers can connect an assistant. The assistant acts as the person who connected it, inside that person&apos;s company.</p>
      </section>

      <section className="mb-10">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">Watching and disconnecting</h2>
        <ul className="list-disc list-inside space-y-2 text-gray-700">
          <li><strong>Settings &rsaquo; AI connections</strong> lists every connected assistant: who connected it, when, and when it was last used.</li>
          <li><strong>Disconnect</strong> ends it at once; the assistant has to be approved again to come back.</li>
          <li>Every request an assistant makes is in <Link href="/docs/activity-log" className="text-primary-600 hover:underline">Settings &rsaquo; Activity log</Link>, under the person who connected it, with the tool it used and the record it read.</li>
          <li>Removing someone from the company, lowering their role below manager, or deactivating them stops their assistant on its next request.</li>
        </ul>
        <Tip>
          Sign-in tokens last an hour and renew themselves while the connection is in use; they are stored only as
          fingerprints, never in readable form.
        </Tip>
      </section>
    </div>
  )
}
