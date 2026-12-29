import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Globe, XCircle } from 'lucide-react'
import { getLlrProxies, type LlrProxyStatus } from '@/lib/api'

/**
 * One line on the South Carolina pipeline page: can runs reach LLR SC (needed for licenses
 * with more than one profession)? Hidden when the status cannot be read (e.g. no access).
 */
export function LlrStatusNotice() {
  const [status, setStatus] = useState<LlrProxyStatus | null>(null)

  useEffect(() => {
    let cancelled = false
    getLlrProxies()
      .then((overview) => { if (!cancelled) setStatus(overview.status || {}) })
      .catch(() => { if (!cancelled) setStatus(null) })
    return () => { cancelled = true }
  }, [])

  if (!status) return null

  const checked = status.checkedAt ? new Date(status.checkedAt).toLocaleString() : null
  const tone = status.reachable === false
    ? 'border-red-200 bg-red-50 text-red-800'
    : status.reachable === true
      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
      : 'border-slate-200 bg-slate-50 text-slate-700'

  return (
    <div className={`mb-4 flex flex-col gap-1 rounded-md border px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between ${tone}`}>
      <div className="flex items-center gap-2">
        {status.reachable === true && <CheckCircle2 className="h-4 w-4" />}
        {status.reachable === false && <XCircle className="h-4 w-4" />}
        {status.reachable === undefined && <Globe className="h-4 w-4" />}
        <span>
          {status.reachable === true && <>LLR SC reachable{status.via ? ` through ${status.via}` : ''}{checked ? ` (checked ${checked})` : ''}.</>}
          {status.reachable === false && <>LLR SC not reachable{checked ? ` at the last check (${checked})` : ''}. Licenses with more than one profession are skipped for manual review and retried on later runs.</>}
          {status.reachable === undefined && <>LLR SC has not been checked yet. It is checked at the start of each run.</>}
        </span>
      </div>
      <Link to="/settings" className="shrink-0 text-xs font-medium underline underline-offset-2">LLR proxies</Link>
    </div>
  )
}
