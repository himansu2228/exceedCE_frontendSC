import { useCallback, useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Globe,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Wifi,
  XCircle,
  AlertTriangle,
} from 'lucide-react'
import {
  checkLlrProxies,
  createLlrProxy,
  deleteLlrProxy,
  getLlrProxies,
  reorderLlrProxies,
  testLlrProxy,
  updateLlrProxy,
  type LlrProxy,
  type LlrProxyOverview,
} from '@/lib/api'

type Message = { type: 'success' | 'error'; text: string } | null

interface FormState {
  id: string | null
  label: string
  server: string
  username: string
  password: string
  hasPassword: boolean
  clearPassword: boolean
}

const emptyForm: FormState = { id: null, label: '', server: '', username: '', password: '', hasPassword: false, clearPassword: false }

function formatWhen(iso?: string | null): string {
  if (!iso) return 'never'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'never' : date.toLocaleString()
}

function roleLabel(index: number): string {
  return index === 0 ? 'Primary' : `Backup ${index}`
}

function CheckBadge({ proxy }: { proxy: LlrProxy }) {
  if (proxy.lastOk === true) {
    return <Badge className="bg-emerald-600 hover:bg-emerald-600">Reachable{proxy.lastLatencyMs ? ` · ${(proxy.lastLatencyMs / 1000).toFixed(1)} s` : ''}</Badge>
  }
  if (proxy.lastOk === false) return <Badge variant="destructive">Not reachable</Badge>
  return <Badge variant="secondary">Not tested</Badge>
}

/**
 * Settings > LLR proxies. LLR SC (verify.llronline.com) only opens from US IPs; South Carolina
 * runs use the first proxy here that reaches it, then the backups, then the server default.
 */
export function LlrProxySettings() {
  const [data, setData] = useState<LlrProxyOverview | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [message, setMessage] = useState<Message>(null)
  const [form, setForm] = useState<FormState | null>(null)
  const [busy, setBusy] = useState<string | null>(null) // which action is running

  const load = useCallback(async () => {
    try {
      setLoadError(null)
      setData(await getLlrProxies())
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load the LLR proxies')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getLlrProxies()
      .then((overview) => { if (!cancelled) setData(overview) })
      .catch((error) => { if (!cancelled) setLoadError(error instanceof Error ? error.message : 'Could not load the LLR proxies') })
      .finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [])

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key)
    setMessage(null)
    try {
      await action()
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Something went wrong' })
    } finally {
      setBusy(null)
    }
  }

  const proxies = data?.proxies ?? []
  const status = data?.status ?? {}

  const saveForm = () => form && run('save', async () => {
    const payload = {
      label: form.label,
      server: form.server,
      username: form.username,
      ...(form.password ? { password: form.password } : {}),
      ...(form.clearPassword && !form.password ? { clearPassword: true } : {}),
    }
    const next = form.id ? await updateLlrProxy(form.id, payload) : await createLlrProxy(payload)
    setData(next)
    setForm(null)
    setMessage({ type: 'success', text: form.id ? 'Proxy updated. Test it to confirm it reaches LLR SC.' : 'Proxy added. Test it to confirm it reaches LLR SC.' })
  })

  const testForm = () => form && run('test-form', async () => {
    const result = await testLlrProxy(form.id
      ? { id: form.id, server: form.server, username: form.username, ...(form.password ? { password: form.password } : {}) }
      : { server: form.server, username: form.username, password: form.password })
    setMessage(result.ok
      ? { type: 'success', text: `LLR SC opened through this proxy in ${(result.latencyMs / 1000).toFixed(1)} s.` }
      : { type: 'error', text: `LLR SC did not open through this proxy: ${result.error}` })
    if (form.id) setData(await getLlrProxies())
  })

  const testSaved = (proxy: LlrProxy) => run(`test-${proxy.id}`, async () => {
    const result = await testLlrProxy({ id: proxy.id })
    setMessage(result.ok
      ? { type: 'success', text: `${proxy.label || proxy.server}: LLR SC opened in ${(result.latencyMs / 1000).toFixed(1)} s.` }
      : { type: 'error', text: `${proxy.label || proxy.server}: ${result.error}` })
    setData(await getLlrProxies())
  })

  const testServerDefault = () => run('test-default', async () => {
    const result = await testLlrProxy({ serverDefault: true })
    setMessage(result.ok
      ? { type: 'success', text: `${result.via}: LLR SC opened in ${(result.latencyMs / 1000).toFixed(1)} s.` }
      : { type: 'error', text: `${result.via}: ${result.error}` })
  })

  const checkAll = () => run('check', async () => {
    const result = await checkLlrProxies()
    setData(result)
    setMessage(result.reachable
      ? { type: 'success', text: `LLR SC is reachable. Runs will use ${result.via}.` }
      : { type: 'error', text: 'LLR SC is not reachable through any proxy. Licenses with more than one profession will be skipped for manual review and retried on later runs.' })
  })

  const toggle = (proxy: LlrProxy, enabled: boolean) => run(`toggle-${proxy.id}`, async () => {
    setData(await updateLlrProxy(proxy.id, { enabled }))
  })

  const move = (index: number, delta: number) => run('order', async () => {
    const ids = proxies.map((p) => p.id)
    const target = index + delta
    if (target < 0 || target >= ids.length) return
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    setData(await reorderLlrProxies(ids))
  })

  const remove = (proxy: LlrProxy) => {
    if (!window.confirm(`Remove the proxy ${proxy.label || proxy.server}?`)) return
    void run(`delete-${proxy.id}`, async () => {
      setData(await deleteLlrProxy(proxy.id))
      setMessage({ type: 'success', text: 'Proxy removed.' })
    })
  }

  const edit = (proxy: LlrProxy) => setForm({
    id: proxy.id,
    label: proxy.label,
    server: proxy.server,
    username: proxy.username,
    password: '',
    hasPassword: proxy.hasPassword,
    clearPassword: false,
  })

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-10 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading LLR proxies...
        </CardContent>
      </Card>
    )
  }

  if (loadError) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 py-8">
          <p className="text-sm text-destructive">{loadError}</p>
          <div><Button variant="outline" size="sm" onClick={() => { setIsLoading(true); void load() }}>Try again</Button></div>
        </CardContent>
      </Card>
    )
  }

  const canAdd = proxies.length < (data?.maxProxies ?? 10)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Globe className="h-5 w-5" />
          LLR proxies (South Carolina)
        </CardTitle>
        <CardDescription>
          LLR SC (verify.llronline.com) only opens from US addresses. It is needed when a license has more than one
          real estate profession. Runs use the first proxy below that reaches LLR SC, then the backups in order,
          then the server default. If a proxy stops working during a run, the next one takes over.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 text-sm">
            <div className="flex items-center gap-2">
              {status.reachable === true && <><CheckCircle2 className="h-4 w-4 text-emerald-600" /><span className="font-medium">LLR SC reachable</span></>}
              {status.reachable === false && <><XCircle className="h-4 w-4 text-destructive" /><span className="font-medium">LLR SC not reachable</span></>}
              {status.reachable === undefined && <><AlertTriangle className="h-4 w-4 text-amber-500" /><span className="font-medium">Not checked yet</span></>}
            </div>
            <p className="text-xs text-muted-foreground">
              Last check: {formatWhen(status.checkedAt)}
              {status.reachable && status.via ? ` · through ${status.via}` : ''}
              {status.reachable === false && status.unreachableSince ? ` · unreachable since ${formatWhen(status.unreachableSince)}` : ''}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={checkAll} disabled={busy !== null}>
            {busy === 'check' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wifi className="mr-2 h-4 w-4" />}
            Check now
          </Button>
        </div>

        {message && (
          <div className={`rounded-md border p-3 text-sm ${message.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
            {message.text}
          </div>
        )}

        <div className="space-y-2">
          {proxies.length === 0 && (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              No proxies added yet. Runs use the server default below.
            </p>
          )}
          {proxies.map((proxy, index) => {
            const enabledIndex = proxies.filter((p, i) => p.enabled && i < index).length
            return (
              <div key={proxy.id} className="flex flex-col gap-3 rounded-md border p-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{proxy.enabled ? roleLabel(enabledIndex) : 'Off'}</Badge>
                    <span className="font-medium">{proxy.label || proxy.server}</span>
                    <CheckBadge proxy={proxy} />
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {proxy.server}
                    {proxy.username ? ` · user ${proxy.username}` : ''}
                    {proxy.hasPassword ? ' · password saved' : ''}
                    {' · '}last test {formatWhen(proxy.lastCheckedAt)}
                  </p>
                  {proxy.lastOk === false && proxy.lastError && (
                    <p className="break-words text-xs text-destructive">{proxy.lastError}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch
                      checked={proxy.enabled}
                      onCheckedChange={(enabled) => toggle(proxy, enabled)}
                      disabled={busy !== null}
                      aria-label={`Use ${proxy.label || proxy.server}`}
                    />
                    Use
                  </label>
                  <Button variant="ghost" size="icon" onClick={() => move(index, -1)} disabled={busy !== null || index === 0} aria-label="Move up">
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => move(index, 1)} disabled={busy !== null || index === proxies.length - 1} aria-label="Move down">
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => testSaved(proxy)} disabled={busy !== null}>
                    {busy === `test-${proxy.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wifi className="mr-2 h-4 w-4" />}
                    Test
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => edit(proxy)} disabled={busy !== null} aria-label="Edit">
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => remove(proxy)} disabled={busy !== null} aria-label="Remove">
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </div>
            )
          })}

          <div className="flex flex-col gap-3 rounded-md border border-dashed p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="outline">Last resort</Badge>
                <span className="text-sm font-medium">{data?.serverDefault.label}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Set on the server (BROWSER_PROXY_SERVER). Used when none of the proxies above reaches LLR SC.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={testServerDefault} disabled={busy !== null}>
              {busy === 'test-default' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wifi className="mr-2 h-4 w-4" />}
              Test
            </Button>
          </div>
        </div>

        {form ? (
          <div className="space-y-4 rounded-md border bg-muted/30 p-4">
            <p className="text-sm font-medium">{form.id ? 'Edit proxy' : 'Add a proxy'}</p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="llr-proxy-server">Address (host:port)</Label>
                <Input
                  id="llr-proxy-server"
                  value={form.server}
                  onChange={(e) => setForm({ ...form, server: e.target.value })}
                  placeholder="198.51.100.7:8080"
                  autoComplete="off"
                />
                <p className="text-xs text-muted-foreground">A US proxy. http:// is assumed. socks5://host:port works only without a username and password.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="llr-proxy-label">Name (optional)</Label>
                <Input
                  id="llr-proxy-label"
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="e.g. Webshare US 1"
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="llr-proxy-username">Username</Label>
                <Input
                  id="llr-proxy-username"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="llr-proxy-password">Password</Label>
                <Input
                  id="llr-proxy-password"
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value, clearPassword: false })}
                  placeholder={form.hasPassword && !form.clearPassword ? 'Saved (leave empty to keep it)' : ''}
                  autoComplete="new-password"
                />
                {form.id && form.hasPassword && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={form.clearPassword}
                      onChange={(e) => setForm({ ...form, clearPassword: e.target.checked, password: e.target.checked ? '' : form.password })}
                    />
                    Remove the saved password
                  </label>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={saveForm} disabled={busy !== null || !form.server.trim()}>
                {busy === 'save' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {form.id ? 'Save changes' : 'Add proxy'}
              </Button>
              <Button variant="outline" onClick={testForm} disabled={busy !== null || !form.server.trim()}>
                {busy === 'test-form' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wifi className="mr-2 h-4 w-4" />}
                Test before saving
              </Button>
              <Button variant="ghost" onClick={() => setForm(null)} disabled={busy === 'save'}>Cancel</Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" onClick={() => { setMessage(null); setForm({ ...emptyForm }) }} disabled={!canAdd || busy !== null}>
            <Plus className="mr-2 h-4 w-4" />
            {proxies.length === 0 ? 'Add a proxy' : 'Add a backup proxy'}
          </Button>
        )}
        {!canAdd && <p className="text-xs text-muted-foreground">The list is full ({data?.maxProxies} proxies). Remove one to add another.</p>}
      </CardContent>
    </Card>
  )
}
