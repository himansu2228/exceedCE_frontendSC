import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { KeyRound, Loader2, RefreshCw, ShieldCheck } from 'lucide-react'
import { checkCebToken, getCebTokenStatus, refreshCebToken, type CebTokenStatus } from '@/lib/api'

type Message = { type: 'success' | 'error'; text: string } | null

function when(iso: string | null): string {
  if (!iso) return 'never'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'never' : date.toLocaleString()
}

/**
 * Settings > CE Broker: the API token CE Broker posting uses. Portal tokens last 14 days; the
 * server logs in to the CE Broker portal for a new one when needed. The token is never shown.
 */
export function CebTokenCard() {
  const [status, setStatus] = useState<CebTokenStatus | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'check' | 'refresh' | null>(null)
  const [message, setMessage] = useState<Message>(null)

  useEffect(() => {
    let cancelled = false
    getCebTokenStatus()
      .then((s) => { if (!cancelled) setStatus(s) })
      .catch((e) => { if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Could not load the token status') })
    return () => { cancelled = true }
  }, [])

  const act = async (kind: 'check' | 'refresh') => {
    setBusy(kind)
    setMessage(null)
    try {
      const result = kind === 'check' ? await checkCebToken() : await refreshCebToken()
      setStatus(result.status)
      if (result.ok === true) {
        setMessage({
          type: 'success',
          text: result.refreshed
            ? 'New CE Broker API token obtained and saved.'
            : `CE Broker accepts the current token${result.warning ? ` (early refresh failed: ${result.warning})` : ''}.`,
        })
      } else if (result.ok === null) {
        setMessage({ type: 'error', text: `Could not reach CE Broker: ${result.error}` })
      } else {
        setMessage({ type: 'error', text: result.error || 'The token could not be refreshed.' })
      }
    } catch (e) {
      setMessage({ type: 'error', text: e instanceof Error ? e.message : 'Something went wrong' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-5 w-5" />
          CE Broker API token
        </CardTitle>
        <CardDescription>
          Roster posting uses the CE Broker portal's login token, which expires after 14 days. The server logs in to
          the CE Broker portal for a new one when CE Broker rejects the current token, or after {status?.refreshAfterDays ?? 12} days.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loadError && <p className="text-sm text-destructive">{loadError}</p>}
        {status && (
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-md border p-3">
              <span className="text-muted-foreground">Status</span>
              {status.lastOk === true && <Badge className="bg-emerald-600 hover:bg-emerald-600">Accepted by CE Broker</Badge>}
              {status.lastOk === false && <Badge variant="destructive">Rejected</Badge>}
              {status.lastOk === null && <Badge variant="secondary">Not checked yet</Badge>}
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <span className="text-muted-foreground">Token in use</span>
              <span>{status.source === 'portal-login' ? `Refreshed ${when(status.obtainedAt)}` : status.hasEnvironmentToken ? 'From the server settings (.env)' : 'None'}</span>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <span className="text-muted-foreground">Last check</span>
              <span>{when(status.lastCheckAt)}</span>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <span className="text-muted-foreground">Automatic refresh</span>
              {status.autoRefreshConfigured
                ? <Badge variant="outline">On</Badge>
                : <Badge variant="secondary">Off: portal username/password not set</Badge>}
            </div>
            {status.lastError && !message && (
              <p className="break-words text-xs text-destructive sm:col-span-2">Last problem: {status.lastError}</p>
            )}
          </div>
        )}

        {message && (
          <div className={`rounded-md border p-3 text-sm ${message.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
            {message.text}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => act('check')} disabled={busy !== null}>
            {busy === 'check' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
            Check token
          </Button>
          <Button onClick={() => act('refresh')} disabled={busy !== null || !status?.autoRefreshConfigured}>
            {busy === 'refresh' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh now
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Refresh now logs in to the CE Broker portal with the server's portal username and password. It can take up to a minute.
        </p>
      </CardContent>
    </Card>
  )
}
