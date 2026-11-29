'use client'

// ============================================
// Settings › AI connections — assistants connected to the company (MCP)
// ============================================
// Who connected which AI assistant (e.g. Claude's custom connector), at what
// access, when it was last used — and Disconnect, which ends it at once.
// Every request an assistant makes is in Settings › Activity log.

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Bot, Loader2, Unplug } from 'lucide-react'
import { useRole } from '@/hooks/useRole'

interface Connection {
  id: string
  person: string | null
  app: string | null
  access: string
  connectedAt: string
  lastUsedAt: string | null
  disconnectedAt: string | null
}

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—')

export default function AiConnectionsPage() {
  const t = useTranslations('aiConnections')
  const { isAdmin, role } = useRole()
  const canDisconnect = isAdmin || role === 'manager'
  const [rows, setRows] = useState<Connection[]>([])
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const address = typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : '/api/mcp'

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/settings/ai-connections')
      const j = await res.json()
      if (j.pending) { setPending(true); return }
      if (!res.ok || !j.success) throw new Error(j.error)
      setRows(j.connections)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('loadFailed'))
    } finally {
      setLoading(false)
    }
  }, [t])
  useEffect(() => { load() }, [load])

  const disconnect = async (c: Connection) => {
    if (!window.confirm(t('confirmDisconnect', { app: c.app ?? t('unnamedApp') }))) return
    setBusy(c.id)
    const res = await fetch(`/api/settings/ai-connections?id=${encodeURIComponent(c.id)}`, { method: 'DELETE' })
    setBusy(null)
    if (!res.ok) setError(t('disconnectFailed'))
    await load()
  }

  return (
    <div className="p-4 md:p-6 max-w-5xl space-y-4">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-lg bg-[#647C47]/10 flex items-center justify-center shrink-0"><Bot className="w-6 h-6 text-[#647C47]" /></div>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-semibold text-gray-900">{t('title')}</h1>
            <p className="text-sm text-gray-600 mt-1">{t('subtitle')}</p>
            <div className="mt-3 text-sm">
              <span className="text-gray-700">{t('address')}</span>
              <code className="ml-2 px-2 py-1 bg-gray-100 rounded text-xs break-all">{address}</code>
            </div>
            <p className="text-xs text-gray-500 mt-2">{t('howTo')}</p>
          </div>
        </div>
      </div>

      {pending && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">{t('pending')}</p>}
      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{error}</p>}
      {loading && <p className="text-sm text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />{t('loading')}</p>}

      {!loading && !pending && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-x-auto">
          {rows.length === 0 ? (
            <p className="p-6 text-sm text-gray-500">{t('empty')}</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-2.5">{t('colApp')}</th>
                  <th className="px-4 py-2.5">{t('colPerson')}</th>
                  <th className="px-4 py-2.5">{t('colAccess')}</th>
                  <th className="px-4 py-2.5">{t('colConnected')}</th>
                  <th className="px-4 py-2.5">{t('colLastUsed')}</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map(c => (
                  <tr key={c.id} className={c.disconnectedAt ? 'text-gray-400' : ''}>
                    <td className="px-4 py-2.5 font-medium">{c.app ?? t('unnamedApp')}</td>
                    <td className="px-4 py-2.5">{c.person ?? '—'}</td>
                    <td className="px-4 py-2.5">{c.access === 'read' ? t('accessRead') : c.access}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{fmt(c.connectedAt)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{fmt(c.lastUsedAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      {c.disconnectedAt ? (
                        <span className="text-xs">{t('disconnectedOn', { when: fmt(c.disconnectedAt) })}</span>
                      ) : canDisconnect && (
                        <button type="button" onClick={() => disconnect(c)} disabled={busy === c.id}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs text-red-700 border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50">
                          <Unplug className="w-3.5 h-3.5" />{t('disconnect')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}
