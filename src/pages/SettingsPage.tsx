import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Save,
  RefreshCw,
  Key,
  Server,
  Database,
  Shield,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  AlertCircle,
  Mail,
} from 'lucide-react'
import { useActiveStateCode } from '@/lib/useActiveStateCode'
import { getSettings, saveSettings, resetSettings, sendNotificationTestEmail, type NotificationAutomationSetting, type Settings } from '@/lib/api'
import { getTenantAccessProfile } from '@/lib/auth'
import { LlrProxySettings } from '@/components/settings/LlrProxySettings'
import { CebTokenCard } from '@/components/settings/CebTokenCard'

type NotificationAutomationDefinition = {
  id: string
  title: string
  description: string
  /** Shown only while one of these states is the Active State; omit for settings that apply to every state. */
  states?: readonly string[]
  /** Always on: cannot be switched off from Settings. */
  required?: boolean
}

const COURSE_UPLOAD_FAILURE_RECIPIENT = 'info@exceedce.com'

const notificationAutomationDefinitions: readonly NotificationAutomationDefinition[] = [
  {
    id: 'course_upload.failed',
    title: 'Failed CE upload alert (all states)',
    description: `Sent whenever any state's course completion is not uploaded because of an error, or a pipeline run fails. Always on and always sent to ${COURSE_UPLOAD_FAILURE_RECIPIENT}.`,
    required: true,
  },
  { id: 'settings.updated', title: 'Settings changed', description: 'Dashboard configuration change alerts.' },
  { id: 'webhook.course_completed', title: 'Webhook course completed', description: 'Course-completion webhook events.' },
  { id: 'webhook.error', title: 'Webhook processing failed', description: 'Errors while processing a course-completion webhook.' },
  { id: 'process.unhandled_rejection', title: 'Unhandled process rejection', description: 'Unhandled asynchronous process errors.' },
  { id: 'process.uncaught_exception', title: 'Uncaught process exception', description: 'Uncaught application exceptions.' },
  { id: 'pipeline.started', title: 'Pipeline started', description: 'Manually started pipeline runs.' },
  { id: 'pipeline.cancelled', title: 'Pipeline cancelled', description: 'Cancelled pipeline runs.' },
  { id: 'pipeline.completed', title: 'Pipeline completed report', description: 'Reports for manual pipeline runs without failures (runs with failures send the failed CE upload alert).' },
  { id: 'roster_pipeline.selected_completed', title: 'Selected roster run report', description: 'Reports for selected roster entries without failures.' },
  { id: 'roster_pipeline.started', title: 'Roster pipeline started', description: 'Manually started roster pipeline runs.' },
  { id: 'roster_pipeline.completed', title: 'Roster pipeline completed report', description: 'Reports for manually started roster runs without failures.' },
  { id: 'roster_pipeline.course_reopened', title: 'Course reopened', description: 'Course reopening events.' },
  { id: 'scheduler.pipeline_completed', title: 'Scheduler "Run now" report', description: 'Reports for scheduler runs started with Run now. Scheduled runs email only when an upload fails.' },
  { id: 'instructor.class_roster', title: 'Instructor class roster', description: 'Instructor class roster emails with workbook attachments.' },
  { id: 'nc.class_roster', title: 'North Carolina class roster', description: 'North Carolina instructor roster emails.', states: ['NC'] },
  { id: 'sales.partner_reconciliation_report', title: 'Partner reconciliation report', description: 'Scheduled partner reconciliation workbooks.' },
  { id: 'student_ce_reported', title: 'Student CE reported', description: 'Student notices after successful live CE reporting.' },
  { id: 'nv_roster_submission', title: 'Nevada roster submission', description: 'Nevada Real Estate Division roster filing emails.', states: ['NV'] },
  { id: 'nv_evaluation_submission', title: 'Nevada evaluation submission', description: 'Nevada Form 612D evaluation emails.', states: ['NV'] },
]

const requiredAutomationIds = new Set(
  notificationAutomationDefinitions.filter(({ required }) => required).map(({ id }) => id),
)

// Older event types the server still stores; their emails are now covered by the rows above.
const legacyNotificationAutomationIds = [
  'pipeline.error',
  'roster_pipeline.selected_error',
  'roster_pipeline.error',
  'scheduler.pipeline_started',
  'scheduler.pipeline_error',
]

const defaultNotificationAutomations = Object.fromEntries(
  [...notificationAutomationDefinitions.map(({ id }) => id), ...legacyNotificationAutomationIds].map((id) => [id, {
    enabled: id !== 'student_ce_reported',
    sendToUser: true,
    sendToAdmins: false,
    customRecipients: '',
  }]),
) as Record<string, NotificationAutomationSetting>

// Default settings for initial state
const defaultSettings: Settings = {
  exceedce_base_url: 'https://exceedce.com/api',
  exceedce_api_key: '',
  ceb_endpoint: 'https://api.cebroker.com/UploadXMLString',
  ceb_provider_id: '',
  ceb_upload_key: '',
  ceb_mode: 'test',
  ceb_dry_run: true,
  ceb_print_xml: false,
  ceb_sc_profession: 'RE',
  ceb_default_profession: 'RE',
  ceb_test_license_override: '',
  ceb_test_course_override: '',
  ledger_path: './data/submissions.json',
  enable_notifications: true,
  email_on_error: true,
  email_recipients: '',
  email_students_on_report: false,
  notification_automations: defaultNotificationAutomations,
}

export function SettingsPage() {
  const activeStateCode = useActiveStateCode()
  // LLR SC proxies only matter for South Carolina runs.
  const showLlrProxies = activeStateCode === 'SC' || getTenantAccessProfile().isSuperAdmin
  const visibleNotificationAutomations = notificationAutomationDefinitions.filter(
    ({ states }) => !states || states.includes(activeStateCode),
  )
  const hiddenStateAutomationCount = notificationAutomationDefinitions.length - visibleNotificationAutomations.length
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isResetting, setIsResetting] = useState(false)
  const [isSendingTest, setIsSendingTest] = useState(false)
  const [config, setConfig] = useState<Settings>(defaultSettings)
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Load settings on mount
  useEffect(() => {
    loadSettings()
  }, [])

  // Auto-clear status message after 5 seconds
  useEffect(() => {
    if (statusMessage) {
      const timer = setTimeout(() => setStatusMessage(null), 5000)
      return () => clearTimeout(timer)
    }
  }, [statusMessage])

  const loadSettings = async () => {
    try {
      setIsLoading(true)
      const settings = await getSettings()
      setConfig(settings)
    } catch (error) {
      console.error('Failed to load settings:', error)
      setStatusMessage({ type: 'error', text: 'Failed to load settings from server' })
    } finally {
      setIsLoading(false)
    }
  }

  const handleSave = async () => {
    for (const [eventType, automation] of Object.entries(config.notification_automations || {})) {
      const recipients = automation.customRecipients.split(/[,;\n]+/).map((recipient) => recipient.trim()).filter(Boolean)
      const invalid = recipients.find((recipient) => recipient.length > 254 || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(recipient))
      if (invalid) {
        setStatusMessage({ type: 'error', text: `Invalid custom recipient for ${eventType}: ${invalid}` })
        return
      }
    }
    try {
      setIsSaving(true)
      const result = await saveSettings(config)
      if (result.success) {
        setStatusMessage({ type: 'success', text: 'Settings saved successfully!' })
      } else {
        setStatusMessage({ type: 'error', text: 'Failed to save settings' })
      }
    } catch (error) {
      console.error('Failed to save settings:', error)
      setStatusMessage({ type: 'error', text: 'Failed to save settings. Please try again.' })
    } finally {
      setIsSaving(false)
    }
  }

  const handleReset = async () => {
    try {
      setIsResetting(true)
      const result = await resetSettings()
      if (result.success && result.settings) {
        setConfig(result.settings)
        setStatusMessage({ type: 'success', text: 'Settings reset to defaults!' })
      } else {
        setStatusMessage({ type: 'error', text: 'Failed to reset settings' })
      }
    } catch (error) {
      console.error('Failed to reset settings:', error)
      setStatusMessage({ type: 'error', text: 'Failed to reset settings. Please try again.' })
    } finally {
      setIsResetting(false)
    }
  }

  const handleSendTestEmail = async () => {
    const to = config.email_recipients.trim()
    if (!to) {
      setStatusMessage({ type: 'error', text: 'Add at least one email recipient first.' })
      return
    }
    try {
      setIsSendingTest(true)
      const result = await sendNotificationTestEmail({
        to,
        includeStudentSample: config.notification_automations.student_ce_reported.enabled,
      })
      if (result.success) {
        setStatusMessage({ type: 'success', text: `Preview emails sent to ${result.recipients}` })
      } else {
        const reason = result.admin?.error || result.admin?.reason || result.student?.error || result.student?.reason || 'unknown error'
        setStatusMessage({ type: 'error', text: `Preview email failed: ${reason}` })
      }
    } catch (error) {
      console.error('Failed to send preview email:', error)
      setStatusMessage({ type: 'error', text: 'Failed to send preview email. Please try again.' })
    } finally {
      setIsSendingTest(false)
    }
  }

  const updateAutomation = (eventType: string, changes: Partial<NotificationAutomationSetting>) => {
    setConfig((current) => ({
      ...current,
      ...(eventType === 'student_ce_reported' && typeof changes.enabled === 'boolean'
        ? { email_students_on_report: changes.enabled }
        : {}),
      notification_automations: {
        // Required alerts are filled in by the server; leaving them out keeps saves working
        // against a server that does not know them yet.
        ...Object.fromEntries(Object.entries(defaultNotificationAutomations).filter(([id]) => !requiredAutomationIds.has(id))),
        ...current.notification_automations,
        [eventType]: {
          ...(current.notification_automations?.[eventType] || defaultNotificationAutomations[eventType]),
          ...changes,
        },
      },
    }))
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="ml-2 text-muted-foreground">Loading settings...</span>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      <Tabs defaultValue="general" className="space-y-6">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="exceedce">ExceedCE</TabsTrigger>
          <TabsTrigger value="cebroker">CE Broker</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          {showLlrProxies && <TabsTrigger value="llr-proxies">LLR proxies</TabsTrigger>}
        </TabsList>

        {/* General Settings */}
        <TabsContent value="general">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Server className="h-5 w-5" />
                General Settings
              </CardTitle>
              <CardDescription>
                Configure general pipeline settings and behavior
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Pipeline Mode</Label>
                  <Select
                    value={config.ceb_mode}
                    onValueChange={(v) => setConfig({ ...config, ceb_mode: v as 'test' | 'live' })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="test">Test Mode</SelectItem>
                      <SelectItem value="live">Live Mode</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Test mode uses CE Broker's test environment
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Ledger Path</Label>
                  <Input
                    value={config.ledger_path}
                    onChange={(e) => setConfig({ ...config, ledger_path: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">
                    Path to the submissions ledger JSON file
                  </p>
                </div>
              </div>

              <Separator />

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Dry Run Mode</Label>
                    <p className="text-xs text-muted-foreground">
                      When enabled, no actual submissions are made to CE Broker
                    </p>
                  </div>
                  <Switch
                    checked={config.ceb_dry_run}
                    onCheckedChange={(v) => setConfig({ ...config, ceb_dry_run: v })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Print XML Payloads</Label>
                    <p className="text-xs text-muted-foreground">
                      Log XML payloads to console for debugging
                    </p>
                  </div>
                  <Switch
                    checked={config.ceb_print_xml}
                    onCheckedChange={(v) => setConfig({ ...config, ceb_print_xml: v })}
                  />
                </div>
              </div>

              {/* Current Status */}
              <div className="rounded-lg bg-slate-50 p-4">
                <h4 className="font-semibold mb-3">Current Configuration Status</h4>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                    <span className="text-sm">ExceedCE API: Connected</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                    <span className="text-sm">CE Broker API: Connected</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                    <span className="text-sm">Ledger: Accessible</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={config.ceb_mode === 'test' ? 'secondary' : 'destructive'}>
                      {config.ceb_mode.toUpperCase()} MODE
                    </Badge>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ExceedCE Settings */}
        <TabsContent value="exceedce">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="h-5 w-5" />
                ExceedCE Configuration
              </CardTitle>
              <CardDescription>
                Configure connection to the ExceedCE learning platform
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Base URL</Label>
                  <Input
                    value={config.exceedce_base_url}
                    onChange={(e) => setConfig({ ...config, exceedce_base_url: e.target.value })}
                  />
                </div>

                <div className="space-y-2">
                  <Label>API Key</Label>
                  <div className="flex gap-2">
                    <Input
                      type="password"
                      value={config.exceedce_api_key}
                      onChange={(e) => setConfig({ ...config, exceedce_api_key: e.target.value })}
                    />
                    <Button variant="outline" size="icon">
                      <Key className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 p-4 bg-green-50 rounded-lg border border-green-200">
                <CheckCircle2 className="h-5 w-5 text-green-600" />
                <span className="text-sm text-green-800">
                  Connection to ExceedCE API is active
                </span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* CE Broker Settings */}
        <TabsContent value="cebroker" className="space-y-6">
          {showLlrProxies && <CebTokenCard />}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                CE Broker Configuration
              </CardTitle>
              <CardDescription>
                Configure CE Broker API credentials and submission settings
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>API Endpoint</Label>
                  <Input
                    value={config.ceb_endpoint}
                    onChange={(e) => setConfig({ ...config, ceb_endpoint: e.target.value })}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Provider ID</Label>
                  <Input
                    value={config.ceb_provider_id}
                    onChange={(e) => setConfig({ ...config, ceb_provider_id: e.target.value })}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Upload Key</Label>
                  <div className="flex gap-2">
                    <Input
                      type="password"
                      value={config.ceb_upload_key}
                      onChange={(e) => setConfig({ ...config, ceb_upload_key: e.target.value })}
                    />
                    <Button variant="outline" size="icon">
                      <Key className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>SC Profession Code</Label>
                  <Input
                    value={config.ceb_sc_profession}
                    onChange={(e) => setConfig({ ...config, ceb_sc_profession: e.target.value })}
                  />
                </div>
              </div>

              <Separator />

              <h4 className="font-semibold">Test Mode Overrides</h4>
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Test License Override</Label>
                  <Input
                    value={config.ceb_test_license_override}
                    onChange={(e) => setConfig({ ...config, ceb_test_license_override: e.target.value })}
                    placeholder="e.g., 99999999"
                  />
                  <p className="text-xs text-muted-foreground">
                    Use this license number in test mode
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Test Course Override</Label>
                  <Input
                    value={config.ceb_test_course_override}
                    onChange={(e) => setConfig({ ...config, ceb_test_course_override: e.target.value })}
                    placeholder="e.g., 900105"
                  />
                  <p className="text-xs text-muted-foreground">
                    Use this CE Broker course ID in test mode
                  </p>
                </div>
              </div>

              {config.ceb_mode === 'live' && (
                <div className="flex items-center gap-2 p-4 bg-red-50 rounded-lg border border-red-200">
                  <AlertTriangle className="h-5 w-5 text-red-600" />
                  <span className="text-sm text-red-800">
                    LIVE MODE is active. Submissions will be sent to the production CE Broker endpoint.
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Notifications Settings */}
        <TabsContent value="notifications">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5" />
                Notification Settings
              </CardTitle>
              <CardDescription>
                Configure email and alert notifications
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Enable Notifications</Label>
                  <p className="text-xs text-muted-foreground">
                    Receive notifications about pipeline events
                  </p>
                </div>
                <Switch
                  checked={config.enable_notifications}
                  onCheckedChange={(v) => setConfig({ ...config, enable_notifications: v })}
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Email on Error</Label>
                  <p className="text-xs text-muted-foreground">
                    Send email when submission errors occur
                  </p>
                </div>
                <Switch
                  checked={config.email_on_error}
                  onCheckedChange={(v) => setConfig({ ...config, email_on_error: v })}
                />
              </div>

              <div className="space-y-2">
                <Label>Email Recipients</Label>
                <Input
                  value={config.email_recipients}
                  onChange={(e) => setConfig({ ...config, email_recipients: e.target.value })}
                  placeholder="email@example.com, another@example.com"
                />
                <p className="text-xs text-muted-foreground">
                  Comma-separated list of email addresses. After every pipeline run they receive a detailed
                  report: who was posted, failed, skipped or already reported, per state (CSV attached).
                </p>
              </div>

              <Separator />
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold">Individual email automations</h3>
                  <p className="text-xs text-muted-foreground">
                    Switch off a specific email type or adjust recipients. Save settings to apply your changes.
                    {hiddenStateAutomationCount > 0 && (
                      <> Showing settings for {activeStateCode} and all states; {hiddenStateAutomationCount} setting{hiddenStateAutomationCount === 1 ? '' : 's'} for other states {hiddenStateAutomationCount === 1 ? 'is' : 'are'} hidden.</>
                    )}
                  </p>
                </div>
                <div className="space-y-2">
                  {visibleNotificationAutomations.map(({ id, title, description, required }) => {
                    const automation = config.notification_automations?.[id] || defaultNotificationAutomations[id]
                    return (
                      <div key={id} className={`rounded-md border p-3 ${required ? 'border-red-200 bg-red-50/40' : ''}`}>
                        <div className="flex items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <Label>{title}</Label>
                              {required && <Badge variant="outline" className="border-red-300 text-[10px] text-red-700">Always on</Badge>}
                            </div>
                            <p className="text-xs text-muted-foreground">{description}</p>
                          </div>
                          <Switch
                            checked={required ? true : automation.enabled}
                            disabled={required}
                            onCheckedChange={(enabled) => updateAutomation(id, { enabled })}
                            aria-label={`Enable ${title}`}
                          />
                        </div>
                        <details className="mt-2 border-t pt-2">
                          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Recipient controls</summary>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <label className="flex items-center justify-between gap-2 rounded-md border p-2 text-xs">
                              <span>Use original recipient(s)</span>
                              <Switch
                                checked={automation.sendToUser}
                                onCheckedChange={(sendToUser) => updateAutomation(id, { sendToUser })}
                                aria-label={`Use original recipients for ${title}`}
                              />
                            </label>
                            <label className="flex items-center justify-between gap-2 rounded-md border p-2 text-xs">
                              <span>Also send to admin recipients</span>
                              <Switch
                                checked={automation.sendToAdmins}
                                onCheckedChange={(sendToAdmins) => updateAutomation(id, { sendToAdmins })}
                                aria-label={`Send to admin recipients for ${title}`}
                              />
                            </label>
                            <div className="space-y-1.5 sm:col-span-2">
                              <Label htmlFor={`custom-recipients-${id}`} className="text-xs">Additional custom recipients</Label>
                              <Input
                                id={`custom-recipients-${id}`}
                                value={automation.customRecipients}
                                onChange={(event) => updateAutomation(id, { customRecipients: event.target.value })}
                                placeholder="person@example.com, another@example.com"
                              />
                              <p className="text-xs text-muted-foreground">Comma-, semicolon- or line-separated email addresses.</p>
                            </div>
                          </div>
                        </details>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-md border border-dashed p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">
                  Send a sample run report and, when enabled, a sample student email (example data) to the recipients above.
                </p>
                <Button variant="outline" size="sm" onClick={handleSendTestEmail} disabled={isSendingTest}>
                  {isSendingTest ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                  Send preview email
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {showLlrProxies && (
          <TabsContent value="llr-proxies">
            <LlrProxySettings />
          </TabsContent>
        )}
      </Tabs>

      {/* Save Button */}
      <div className="flex flex-col gap-3">
        {/* Status Message */}
        {statusMessage && (
          <div
            className={`flex items-center gap-2 p-3 rounded-lg ${
              statusMessage.type === 'success'
                ? 'bg-green-50 border border-green-200 text-green-800'
                : 'bg-red-50 border border-red-200 text-red-800'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 text-green-600" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-600" />
            )}
            <span className="text-sm">{statusMessage.text}</span>
          </div>
        )}
        
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={handleReset} disabled={isResetting || isSaving}>
            {isResetting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Resetting...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4 mr-2" />
                Reset to Defaults
              </>
            )}
          </Button>
          <Button onClick={handleSave} disabled={isSaving || isResetting}>
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" />
                Save Changes
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}
