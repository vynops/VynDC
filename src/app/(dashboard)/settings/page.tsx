'use client'
import { useState, useEffect } from 'react'
import useSWR from 'swr'
import type { CopilotUsageResponse } from '@/lib/copilot-usage'
import { Save, Eye, EyeOff, RefreshCw, Brain, Bell, Database, Settings as SettingsIcon, Mail, Server, GitBranch, Send, CheckCircle, XCircle, AlertTriangle, Shield, Loader2, Info } from 'lucide-react'
import AboutPanel from '@/components/settings/AboutPanel'

const fetcher = (url: string) => fetch(url).then(r => r.json())
const MASKED = '***configured***'

const TABS = [
  { id: 'infrastructure', label: 'Infrastructure', icon: Database },
  { id: 'alerting', label: 'Alerting', icon: Bell },
  { id: 'email', label: 'Email', icon: Mail },
  { id: 'ai', label: 'AI Copilot', icon: Brain },
  { id: 'general', label: 'General', icon: SettingsIcon },
  { id: 'audit', label: 'Audit Log', icon: Shield },
  { id: 'about', label: 'About', icon: Info },
] as const
type TabId = typeof TABS[number]['id']
const FORM_TABS: TabId[] = ['infrastructure', 'alerting', 'email', 'ai', 'general']

const AI_PROVIDERS = [
  {
    id: 'groq',
    label: 'Groq (Recommended)',
    keyLabel: 'Groq API Key',
    keyPlaceholder: 'gsk_...',
    defaultModel: 'openai/gpt-oss-20b',
    models: [
      { value: 'openai/gpt-oss-20b', label: 'GPT OSS 20B (Recommended)' },
    ],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    keyLabel: 'OpenAI API Key',
    keyPlaceholder: 'sk-...',
    defaultModel: 'gpt-4o-mini',
    models: [
      { value: 'gpt-4o', label: 'GPT-4o' },
      { value: 'gpt-4o-mini', label: 'GPT-4o Mini (Fast)' },
      { value: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
    ],
  },
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    keyLabel: 'Claude API Key',
    keyPlaceholder: 'sk-ant-...',
    defaultModel: 'claude-3-5-sonnet-latest',
    models: [
      { value: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet' },
      { value: 'claude-3-haiku-latest', label: 'Claude 3 Haiku (Fast)' },
      { value: 'claude-3-opus-latest', label: 'Claude 3 Opus' },
    ],
  },
  {
    id: 'google',
    label: 'Google (Gemini)',
    keyLabel: 'Gemini API Key',
    keyPlaceholder: 'AIza...',
    defaultModel: 'gemini-2.0-flash',
    models: [
      { value: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
      { value: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' },
      { value: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
    ],
  },
  {
    id: 'custom',
    label: 'Custom / OpenAI-Compatible',
    keyLabel: 'API Key',
    keyPlaceholder: 'your-api-key',
    defaultModel: 'your-model-id',
    models: [],
  },
] as const

type AIProviderId = typeof AI_PROVIDERS[number]['id']

interface AppSettings {
  // Infrastructure
  prometheusUrl: string
  alertmanagerUrl: string
  snmpCommunity: string
  snmpPduHost: string
  pduVendor: 'apc' | 'raritan' | 'vertiv' | 'eaton' | 'servertech' | 'generic'
  pduOutletOid: string
  ipmiDefaultUser: string
  ipmiDefaultPassword: string
  rackTopologyFile: string
  cmdbInventoryFile: string
  // Alerting thresholds
  criticalTempThreshold: number
  warningTempThreshold: number
  diskFailureAlertDays: number
  powerAlertPctOverBudget: number
  // Alerting delivery
  slackWebhookUrl: string
  teamsWebhookUrl: string
  customWebhookUrl: string
  notificationTeam: string
  alertEmailEnabled: boolean
  alertRecipients: string
  smtpHost: string
  smtpPort: number
  smtpUser: string
  smtpPassword: string
  smtpFrom: string
  // AI Copilot
  aiProvider: AIProviderId
  aiApiKey: string
  aiBaseUrl: string
  aiModel: string
  groqApiKey: string
  // General
  defaultRefreshInterval: number
}

interface AuditEntry {
  ts: string
  actor: string
  action: string
  detail: string
  ip: string
}

interface ToastState {
  kind: 'success' | 'warning' | 'error'
  title: string
  message: string
}

const ACTION_COLOR: Record<string, string> = {
  'login.success':    'text-green-400',
  'login.fail':       'text-red-400',
  'login.rate_limited': 'text-red-500',
  'logout':           'text-slate-400',
  'settings.update':  'text-blue-400',
  'user.create':      'text-cyan-400',
  'user.update':      'text-yellow-400',
  'user.delete':      'text-red-400',
  'incident.resolve': 'text-green-400',
  'incident.acknowledge': 'text-yellow-400',
  'incident.assign':  'text-blue-400',
  'incident.update':  'text-slate-400',
  'update.verify':    'text-sky-400',
  'update.approve':   'text-amber-400',
  'user.super_admin.designate': 'text-amber-400',
}

export default function SettingsPage() {
  const { data: settings, mutate } = useSWR<AppSettings>('/api/settings', fetcher)
  const { data: usage, mutate: refreshUsage } = useSWR<CopilotUsageResponse>('/api/copilot/usage', fetcher, { refreshInterval: 30000 })
  const { data: auditLog = [], mutate: refreshAudit } = useSWR<AuditEntry[]>('/api/audit?limit=100', fetcher, { refreshInterval: 60000 })
  const [tab, setTab] = useState<TabId>('infrastructure')
  const [form, setForm] = useState<AppSettings | null>(null)
  const [showKey, setShowKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [toast, setToast] = useState<ToastState | null>(null)
  const [testTo, setTestTo] = useState('')
  const [testStatus, setTestStatus] = useState<'idle'|'sending'|'ok'|'error'>('idle')
  const [testMsg, setTestMsg] = useState('')
  const [testingChannel, setTestingChannel] = useState<string | null>(null)
  const [channelTestResults, setChannelTestResults] = useState<Record<string, { ok: boolean; msg: string }>>({})
  const [testingAi, setTestingAi] = useState(false)
  const [aiTestResult, setAiTestResult] = useState<{ kind: ToastState['kind']; msg: string } | null>(null)
  const [connTest, setConnTest] = useState<Record<string, { status: 'idle'|'testing'|'ok'|'error'; msg: string }>>({})

  function showToast(kind: ToastState['kind'], title: string, message: string) {
    setToast({ kind, title, message })
    setTimeout(() => setToast(null), 4500)
  }

  async function testConnection(key: string, type: string, params: Record<string, string>) {
    setConnTest(t => ({ ...t, [key]: { status: 'testing', msg: '' } }))
    try {
      const res = await fetch('/api/settings/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, ...params }),
      })
      const json = await res.json()
      setConnTest(t => ({ ...t, [key]: { status: res.ok ? 'ok' : 'error', msg: json.message || json.error || '' } }))
      if (res.ok) showToast('success', 'Connection Test Passed', json.message || `${type} is reachable.`)
      else showToast('error', 'Connection Test Failed', json.message || json.error || `${type} is unreachable.`)
    } catch (e) {
      setConnTest(t => ({ ...t, [key]: { status: 'error', msg: e instanceof Error ? e.message : 'Network error' } }))
      showToast('error', 'Connection Test Failed', e instanceof Error ? e.message : 'Network error')
    }
    setTimeout(() => setConnTest(t => ({ ...t, [key]: { status: 'idle', msg: '' } })), 8000)
  }

  async function sendTestEmail() {
    setTestStatus('sending'); setTestMsg('')
    try {
      const res = await fetch('/api/settings/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: testTo.trim() || undefined,
          smtpHost: form?.smtpHost,
          smtpPort: form?.smtpPort,
          smtpUser: form?.smtpUser,
          smtpPassword: form?.smtpPassword,
          smtpFrom: form?.smtpFrom,
        }),
      })
      const json = await res.json()
      if (res.ok) {
        const msg = `Sent to ${json.to}`
        setTestStatus('ok')
        setTestMsg(msg)
        showToast('success', 'SMTP Test Passed', msg)
      } else {
        const msg = json.error ?? 'Unknown error'
        setTestStatus('error')
        setTestMsg(msg)
        showToast('error', 'SMTP Test Failed', msg)
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Network error'
      setTestStatus('error')
      setTestMsg(msg)
      showToast('error', 'SMTP Test Failed', msg)
    }
    setTimeout(() => setTestStatus('idle'), 8000)
  }

  async function sendWebhookTest(channel: 'slackWebhookUrl' | 'teamsWebhookUrl' | 'customWebhookUrl', webhookUrl: string) {
    setTestingChannel(channel)
    setChannelTestResults(prev => {
      const next = { ...prev }
      delete next[channel]
      return next
    })

    if (!webhookUrl.trim()) {
      setChannelTestResults(prev => ({ ...prev, [channel]: { ok: false, msg: 'Webhook URL is empty.' } }))
      setTestingChannel(null)
      showToast('error', 'Webhook Test Failed', 'Webhook URL is empty.')
      return
    }

    try {
      const res = await fetch('/api/settings/test-notification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, url: webhookUrl, notificationTeam: form?.notificationTeam || '' }),
      })
      const json = await res.json() as { ok?: boolean; message?: string; error?: string }
      setChannelTestResults(prev => ({
        ...prev,
        [channel]: {
          ok: !!(res.ok && json.ok !== false),
          msg: json.message ?? json.error ?? (res.ok ? 'Webhook accepted' : 'Webhook test failed'),
        },
      }))
      const msg = json.message ?? json.error ?? (res.ok ? 'Webhook accepted' : 'Webhook test failed')
      showToast(res.ok && json.ok !== false ? 'success' : 'error', 'Webhook Test', msg)
    } catch (e) {
      setChannelTestResults(prev => ({
        ...prev,
        [channel]: { ok: false, msg: e instanceof Error ? e.message : 'Network error' },
      }))
      showToast('error', 'Webhook Test Failed', e instanceof Error ? e.message : 'Network error')
    } finally {
      setTestingChannel(null)
    }
  }

  async function testAiConnection() {
    if (!form) return
    setTestingAi(true)
    setAiTestResult(null)
    try {
      const res = await fetch('/api/copilot/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: form.aiProvider,
          apiKey: form.aiApiKey,
          model: form.aiModel,
          baseUrl: form.aiBaseUrl,
        }),
      })
      const json = await res.json() as {
        ok?: boolean
        message?: string
        error?: string
        modelAvailable?: boolean
        suggestedModel?: string | null
      }

      const suggestionChanged = json.modelAvailable === false && !!json.suggestedModel && json.suggestedModel !== form.aiModel
      if (suggestionChanged && json.suggestedModel) {
        update('aiModel', json.suggestedModel)
      }

      const msg = json.message ?? json.error ?? (res.ok ? 'Connected' : 'Connection failed')
      const kind = json.modelAvailable === false
        ? 'warning'
        : res.ok && json.ok !== false ? 'success' : 'error'
      const resultMessage = suggestionChanged
        ? `${msg} The suggested model was filled in; save settings and test again.`
        : msg
      setAiTestResult({ kind, msg: resultMessage })
      showToast(kind, kind === 'warning' ? 'Provider Connected, Model Unavailable' : 'AI Test Connection', resultMessage)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Network error'
      setAiTestResult({ kind: 'error', msg })
      showToast('error', 'AI Test Connection Failed', msg)
    } finally {
      setTestingAi(false)
    }
  }

  useEffect(() => { if (settings && !form) setForm(settings) }, [settings])

  function update<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setForm(f => f ? { ...f, [key]: value } : f)
    setSaved(false)
    setSaveError('')
  }

  async function save() {
    if (!form) return
    setSaving(true)
    setSaveError('')
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const updated = await res.json() as Partial<AppSettings> & { error?: string }
      if (!res.ok) {
        throw new Error(updated.error || 'Failed to save settings')
      }
      const next = {
        ...form,
        ...updated,
        aiApiKey: (updated.aiApiKey as string) || (form.aiApiKey ? MASKED : ''),
        groqApiKey: (updated.groqApiKey as string) || (form.groqApiKey ? MASKED : ''),
      } as AppSettings
      setForm(next)
      mutate(next, false)
      setSaved(true)
      showToast('success', 'Settings Saved', 'Configuration was saved successfully.')
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to save settings'
      console.error('[settings] save failed:', msg)
      setSaveError(msg)
      setSaved(false)
      showToast('error', 'Save Failed', msg)
    } finally {
      setSaving(false)
    }
    setTimeout(() => setSaved(false), 3000)
  }

  if (!form) return <div className="p-6 text-slate-500 text-sm">Loading...</div>

  const isLive = !!(form.prometheusUrl || form.alertmanagerUrl)
  const currentProvider = AI_PROVIDERS.find(p => p.id === form.aiProvider) ?? AI_PROVIDERS[0]

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-3xl mx-auto">
      <div className="flex gap-1 bg-[#111827] border border-slate-800/60 rounded-2xl p-1 overflow-x-auto">
        {TABS.map(t => {
          const Icon = t.icon
          return (
            <button key={t.id} onClick={() => setTab(t.id)} title={t.label}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors flex-shrink-0 ${tab === t.id ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30' : 'text-slate-400 hover:text-slate-200 border border-transparent'}`}>
              <Icon size={13} /><span className="hidden sm:inline">{t.label}</span>
            </button>
          )
        })}
      </div>

      {toast && (
        <div className={`rounded-xl border px-3 py-2 text-xs ${toast.kind === 'success' ? 'bg-green-500/10 border-green-500/30 text-green-300' : toast.kind === 'warning' ? 'bg-amber-500/10 border-amber-500/30 text-amber-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>
          <div className="font-semibold">{toast.title}</div>
          <div className="mt-0.5 break-all">{toast.message}</div>
        </div>
      )}

      {tab === 'infrastructure' && (<>
      {/* Status banner */}
      {isLive ? (
        <div className="bg-green-500/10 border border-green-500/30 rounded-2xl px-4 py-3 flex items-center gap-2 text-xs text-green-400">
          <Database size={13} />
          <strong>Live Mode</strong> — Connected to real data sources. Prometheus and Alertmanager are configured.
        </div>
      ) : (
        <div className="bg-blue-500/10 border border-blue-500/30 rounded-2xl px-4 py-3 flex items-center gap-2 text-xs text-blue-400">
          <Database size={13} />
          <strong>Demo Mode</strong> — Using simulated datacenter data. Connect Prometheus, SNMP or IPMI in Infrastructure settings for live data.
        </div>
      )}

      {/* Infrastructure */}
      <Section icon={Database} title="Infrastructure" subtitle="Data source connections">
        <Field label="Prometheus URL" hint="Covers: Servers, Storage, Network pages">
          <div className="flex gap-2">
            <input value={form.prometheusUrl} onChange={e => update('prometheusUrl', e.target.value)} placeholder="http://prometheus:9090"
              className="settings-input flex-1" />
            <button
              onClick={() => testConnection('prometheus', 'prometheus', { url: form.prometheusUrl })}
              disabled={!form.prometheusUrl || connTest.prometheus?.status === 'testing'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-700/50 border border-slate-600/40 text-slate-300 text-xs font-medium hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              {connTest.prometheus?.status === 'testing' ? 'Testing…' : 'Test'}
            </button>
          </div>
          {connTest.prometheus?.status === 'ok' && <div className="flex items-center gap-1.5 text-[11px] text-green-400 mt-1"><CheckCircle size={11} />{connTest.prometheus.msg}</div>}
          {connTest.prometheus?.status === 'error' && <div className="flex items-start gap-1.5 text-[11px] text-red-400 mt-1"><XCircle size={11} className="shrink-0 mt-0.5" /><span>{connTest.prometheus.msg}</span></div>}
          {!connTest.prometheus?.status || connTest.prometheus.status === 'idle' ? <div className="text-[10px] text-slate-600 mt-1">Health endpoint: <code className="bg-slate-800 text-slate-400 px-1 rounded">/-/healthy</code></div> : null}
        </Field>
        <Field label="Alertmanager URL" hint="Covers: Incidents page — real alerts">
          <div className="flex gap-2">
            <input value={form.alertmanagerUrl} onChange={e => update('alertmanagerUrl', e.target.value)} placeholder="http://alertmanager:9093"
              className="settings-input flex-1" />
            <button
              onClick={() => testConnection('alertmanager', 'alertmanager', { url: form.alertmanagerUrl })}
              disabled={!form.alertmanagerUrl || connTest.alertmanager?.status === 'testing'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-700/50 border border-slate-600/40 text-slate-300 text-xs font-medium hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              {connTest.alertmanager?.status === 'testing' ? 'Testing…' : 'Test'}
            </button>
          </div>
          {connTest.alertmanager?.status === 'ok' && <div className="flex items-center gap-1.5 text-[11px] text-green-400 mt-1"><CheckCircle size={11} />{connTest.alertmanager.msg}</div>}
          {connTest.alertmanager?.status === 'error' && <div className="flex items-start gap-1.5 text-[11px] text-red-400 mt-1"><XCircle size={11} className="shrink-0 mt-0.5" /><span>{connTest.alertmanager.msg}</span></div>}
          {!connTest.alertmanager?.status || connTest.alertmanager.status === 'idle' ? <div className="text-[10px] text-slate-600 mt-1">Health endpoint: <code className="bg-slate-800 text-slate-400 px-1 rounded">/-/healthy</code></div> : null}
        </Field>
        <Field label="SNMP Community" hint="Used for network switches & PDUs">
          <input value={form.snmpCommunity} onChange={e => update('snmpCommunity', e.target.value)} placeholder="public"
            className="settings-input" />
          <div className="text-[10px] text-slate-600 mt-1">Test connectivity: <code className="bg-slate-800 text-slate-300 px-1 rounded">snmpwalk -v2c -c public &lt;host&gt;</code></div>
        </Field>
        <Field label="SNMP PDU Host" hint="Covers: Power page — PDU wattage & outlet data">
          <div className="flex gap-2">
            <input value={form.snmpPduHost} onChange={e => update('snmpPduHost', e.target.value)} placeholder="192.168.1.10"
              className="settings-input flex-1" />
            <button
              onClick={() => testConnection('snmp', 'snmp', { host: form.snmpPduHost, community: form.snmpCommunity })}
              disabled={!form.snmpPduHost || connTest.snmp?.status === 'testing'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-700/50 border border-slate-600/40 text-slate-300 text-xs font-medium hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              {connTest.snmp?.status === 'testing' ? 'Testing…' : 'Test'}
            </button>
          </div>
          {connTest.snmp?.status === 'ok' && <div className="flex items-center gap-1.5 text-[11px] text-green-400 mt-1"><CheckCircle size={11} /><span className="truncate">{connTest.snmp.msg}</span></div>}
          {connTest.snmp?.status === 'error' && <div className="flex items-start gap-1.5 text-[11px] text-red-400 mt-1"><XCircle size={11} className="shrink-0 mt-0.5" /><span>{connTest.snmp.msg}</span></div>}
          {!connTest.snmp?.status || connTest.snmp.status === 'idle' ? <div className="text-[10px] text-slate-600 mt-1">Uses community from field above · runs <code className="bg-slate-800 text-slate-400 px-1 rounded">snmpget sysDescr.0</code> server-side</div> : null}
        </Field>
        <Field label="PDU Vendor" hint="Selects the default outlet-metering OID for the Power page">
          <select value={form.pduVendor} onChange={e => update('pduVendor', e.target.value as AppSettings['pduVendor'])}
            className="settings-input">
            <option value="apc">APC (Schneider Electric)</option>
            <option value="raritan">Raritan</option>
            <option value="vertiv">Vertiv / Geist</option>
            <option value="eaton">Eaton ePDU</option>
            <option value="servertech">Server Technology Sentry</option>
            <option value="generic">Generic / Unknown</option>
          </select>
          <div className="text-[10px] text-slate-600 mt-1">Exact OID can vary by model & firmware — use the override below if outlet data doesn&apos;t appear.</div>
        </Field>
        <Field label="PDU Outlet OID (override)" hint="Optional — paste the exact OID from your PDU's MIB if the vendor default doesn't match">
          <input value={form.pduOutletOid} onChange={e => update('pduOutletOid', e.target.value)} placeholder="1.3.6.1.4.1.318.1.1.12.3.5.1.1.2"
            className="settings-input" />
        </Field>
        <Field label="IPMI Default User" hint="Covers: Power page — per-server wattage & temp">
          <input value={form.ipmiDefaultUser} onChange={e => update('ipmiDefaultUser', e.target.value)} placeholder="admin"
            className="settings-input" />
          <div className="text-[10px] text-slate-600 mt-1">Test BMC access: <code className="bg-slate-800 text-slate-300 px-1 rounded">ipmitool -H &lt;host&gt; -U admin -P &lt;pass&gt; power status</code></div>
        </Field>
        <Field label="IPMI Default Password">
          <input type="password" value={form.ipmiDefaultPassword} onChange={e => update('ipmiDefaultPassword', e.target.value)} placeholder="••••••••"
            className="settings-input" autoComplete="off" />
        </Field>
        <Field label="Rack Topology File" hint="Covers: Rack View — server U-slot positions (JSON path on server)">
          <input value={form.rackTopologyFile} onChange={e => update('rackTopologyFile', e.target.value)} placeholder="/etc/vyndc/rack-topology.json"
            className="settings-input" />
          <div className="text-[10px] text-slate-600 mt-1">Must be readable by the VynDC process: <code className="bg-slate-800 text-slate-300 px-1 rounded">cat /etc/vyndc/rack-topology.json | jq .</code></div>
        </Field>
        <Field label="CMDB Inventory File" hint="Covers: Assets page — warranty, purchase date, model (JSON/CSV path)">
          <input value={form.cmdbInventoryFile} onChange={e => update('cmdbInventoryFile', e.target.value)} placeholder="/etc/vyndc/inventory.json"
            className="settings-input" />
        </Field>
      </Section>

      </>)}

      {/* Alerting */}
      {tab === 'alerting' && (
      <Section icon={Bell} title="Alerting" subtitle="Thresholds & notifications">
        <Field label="Critical Temp Threshold (°C)">
          <input type="number" value={form.criticalTempThreshold} onChange={e => update('criticalTempThreshold', +e.target.value)}
            className="settings-input w-24" min={60} max={100} />
        </Field>
        <Field label="Warning Temp Threshold (°C)">
          <input type="number" value={form.warningTempThreshold} onChange={e => update('warningTempThreshold', +e.target.value)}
            className="settings-input w-24" min={50} max={90} />
        </Field>
        <Field label="Disk Failure Alert (days before)">
          <input type="number" value={form.diskFailureAlertDays} onChange={e => update('diskFailureAlertDays', +e.target.value)}
            className="settings-input w-24" min={1} max={90} />
        </Field>
        <Field label="Power Budget Alert (% over)">
          <input type="number" value={form.powerAlertPctOverBudget} onChange={e => update('powerAlertPctOverBudget', +e.target.value)}
            className="settings-input w-24" min={1} max={50} />
        </Field>
        <Field label="Slack Webhook URL">
          <div className="flex gap-2">
            <input value={form.slackWebhookUrl} onChange={e => update('slackWebhookUrl', e.target.value)} placeholder="https://hooks.slack.com/..."
              className="settings-input flex-1" />
            <button
              onClick={() => sendWebhookTest('slackWebhookUrl', form.slackWebhookUrl)}
              disabled={testingChannel === 'slackWebhookUrl' || !form.slackWebhookUrl}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-700/50 border border-slate-600/40 text-slate-300 text-xs font-medium hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              {testingChannel === 'slackWebhookUrl' ? 'Testing…' : 'Test'}
            </button>
          </div>
          {channelTestResults.slackWebhookUrl?.ok && (
            <div className="flex items-center gap-1.5 text-[11px] text-green-400 mt-1">
              <CheckCircle size={11} /> {channelTestResults.slackWebhookUrl.msg}
            </div>
          )}
          {channelTestResults.slackWebhookUrl && !channelTestResults.slackWebhookUrl.ok && (
            <div className="flex items-start gap-1.5 text-[11px] text-red-400 mt-1">
              <XCircle size={11} className="shrink-0 mt-0.5" />
              <span>{channelTestResults.slackWebhookUrl.msg}</span>
            </div>
          )}
        </Field>
        <Field label="Microsoft Teams Webhook">
          <div className="flex gap-2">
            <input value={form.teamsWebhookUrl} onChange={e => update('teamsWebhookUrl', e.target.value)} placeholder="https://outlook.webhook.office.com/..."
              className="settings-input flex-1" />
            <button
              onClick={() => sendWebhookTest('teamsWebhookUrl', form.teamsWebhookUrl)}
              disabled={testingChannel === 'teamsWebhookUrl' || !form.teamsWebhookUrl}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-700/50 border border-slate-600/40 text-slate-300 text-xs font-medium hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              {testingChannel === 'teamsWebhookUrl' ? 'Testing…' : 'Test'}
            </button>
          </div>
          {channelTestResults.teamsWebhookUrl?.ok && (
            <div className="flex items-center gap-1.5 text-[11px] text-green-400 mt-1">
              <CheckCircle size={11} /> {channelTestResults.teamsWebhookUrl.msg}
            </div>
          )}
          {channelTestResults.teamsWebhookUrl && !channelTestResults.teamsWebhookUrl.ok && (
            <div className="flex items-start gap-1.5 text-[11px] text-red-400 mt-1">
              <XCircle size={11} className="shrink-0 mt-0.5" />
              <span>{channelTestResults.teamsWebhookUrl.msg}</span>
            </div>
          )}
        </Field>
        <Field label="Custom Webhook URL" hint="Sends JSON POST payload for external systems">
          <div className="flex gap-2">
            <input value={form.customWebhookUrl} onChange={e => update('customWebhookUrl', e.target.value)} placeholder="https://your-endpoint.example/api/alerts"
              className="settings-input flex-1" />
            <button
              onClick={() => sendWebhookTest('customWebhookUrl', form.customWebhookUrl)}
              disabled={testingChannel === 'customWebhookUrl' || !form.customWebhookUrl}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-700/50 border border-slate-600/40 text-slate-300 text-xs font-medium hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              {testingChannel === 'customWebhookUrl' ? 'Testing…' : 'Test'}
            </button>
          </div>
          {channelTestResults.customWebhookUrl?.ok && (
            <div className="flex items-center gap-1.5 text-[11px] text-green-400 mt-1">
              <CheckCircle size={11} /> {channelTestResults.customWebhookUrl.msg}
            </div>
          )}
          {channelTestResults.customWebhookUrl && !channelTestResults.customWebhookUrl.ok && (
            <div className="flex items-start gap-1.5 text-[11px] text-red-400 mt-1">
              <XCircle size={11} className="shrink-0 mt-0.5" />
              <span>{channelTestResults.customWebhookUrl.msg}</span>
            </div>
          )}
        </Field>
        <Field label="Notify Team" hint="Optional label sent with webhook payloads for routing">
          <input value={form.notificationTeam} onChange={e => update('notificationTeam', e.target.value)} placeholder="SRE Team"
            className="settings-input" />
        </Field>
        <Field label="Email Alerts">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.alertEmailEnabled} onChange={e => update('alertEmailEnabled', e.target.checked)}
              className="w-4 h-4 rounded accent-orange-500" />
            <span className="text-xs text-slate-400">Enable email alerts</span>
          </label>
        </Field>
        <Field label="Default Recipients" hint="Fallback emails when no routing rule matches (comma-separated)">
          <input value={form.alertRecipients ?? ''} onChange={e => update('alertRecipients', e.target.value)}
            placeholder="ops@example.com, manager@example.com"
            className="settings-input" />
        </Field>
      </Section>

      )}

      {/* SMTP */}
      {tab === 'email' && (
      <Section icon={Mail} title="SMTP / Email Delivery" subtitle="Outbound email for alert notifications">
        <Field label="SMTP Host" hint="e.g. smtp.gmail.com, smtp.office365.com, your mail server">
          <input value={form.smtpHost} onChange={e => update('smtpHost', e.target.value)} placeholder="smtp.gmail.com"
            className="settings-input" />
        </Field>
        <Field label="SMTP Port" hint="587 = STARTTLS (recommended), 465 = SSL, 25 = plain">
          <input type="number" value={form.smtpPort} onChange={e => update('smtpPort', +e.target.value)}
            className="settings-input w-24" min={1} max={65535} />
        </Field>
        <Field label="SMTP Username" hint="Usually your full email address">
          <input value={form.smtpUser} onChange={e => update('smtpUser', e.target.value)} placeholder="alerts@example.com"
            className="settings-input" />
        </Field>
        <Field label="SMTP Password">
          <input type="password" value={form.smtpPassword} onChange={e => update('smtpPassword', e.target.value)} placeholder="••••••••"
            className="settings-input" autoComplete="off" />
        </Field>
        <Field label="From Address" hint="Sender address shown in alert emails">
          <input value={form.smtpFrom} onChange={e => update('smtpFrom', e.target.value)} placeholder="VynDC Alerts <alerts@example.com>"
            className="settings-input" />
        </Field>
        <Field label="Send Test Email" hint="Verifies SMTP connection and sends a test message">
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <input
                value={testTo}
                onChange={e => setTestTo(e.target.value)}
                placeholder={form.alertRecipients?.split(',')[0]?.trim() || form.smtpUser || 'you@example.com'}
                className="settings-input flex-1"
                type="email"
              />
              <button
                onClick={sendTestEmail}
                disabled={testStatus === 'sending' || !form.smtpHost}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400 text-xs font-medium hover:bg-blue-500/25 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
              >
                <Send size={11} />
                {testStatus === 'sending' ? 'Sending…' : 'Send Test'}
              </button>
            </div>
            {testStatus === 'ok' && (
              <div className="flex items-center gap-1.5 text-xs text-green-400">
                <CheckCircle size={12} /> {testMsg}
              </div>
            )}
            {testStatus === 'error' && (
              <div className="flex items-start gap-1.5 text-xs text-red-400">
                <XCircle size={12} className="shrink-0 mt-0.5" />
                <span className="break-all">{testMsg}</span>
              </div>
            )}
            {!form.smtpHost && (
              <div className="text-[10px] text-slate-600">Configure SMTP Host above and save first.</div>
            )}
          </div>
        </Field>
      </Section>

      )}

      {/* AI Copilot */}
      {tab === 'ai' && (
      <Section icon={Brain} title="AI Copilot" subtitle="Provider, model, and API configuration">
        <Field label="AI Provider">
          <select
            value={form.aiProvider}
            onChange={e => {
              const provider = AI_PROVIDERS.find(p => p.id === e.target.value as AIProviderId) ?? AI_PROVIDERS[0]
              update('aiProvider', provider.id)
              update('aiModel', provider.defaultModel)
              update('aiApiKey', '')
              if (provider.id === 'groq') update('groqApiKey', '')
              setAiTestResult(null)
            }}
            className="settings-input"
          >
            {AI_PROVIDERS.map(p => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </Field>
        <Field label={currentProvider.keyLabel}>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input type={showKey ? 'text' : 'password'} value={form.aiApiKey}
                onChange={e => {
                  update('aiApiKey', e.target.value)
                  if (form.aiProvider === 'groq') update('groqApiKey', e.target.value)
                  setAiTestResult(null)
                }} placeholder={currentProvider.keyPlaceholder}
                className="settings-input w-full pr-9" autoComplete="off" />
              <button type="button" onClick={() => setShowKey(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          {form.aiProvider === 'groq' && <div className="text-[10px] text-slate-600 mt-1">Get your key at <a href="https://console.groq.com" target="_blank" rel="noreferrer" className="text-orange-400 hover:underline">console.groq.com</a></div>}
          {form.aiProvider === 'openai' && <div className="text-[10px] text-slate-600 mt-1">Get your key at <a href="https://platform.openai.com" target="_blank" rel="noreferrer" className="text-orange-400 hover:underline">platform.openai.com</a></div>}
          {form.aiProvider === 'anthropic' && <div className="text-[10px] text-slate-600 mt-1">Get your key at <a href="https://console.anthropic.com" target="_blank" rel="noreferrer" className="text-orange-400 hover:underline">console.anthropic.com</a></div>}
          {form.aiProvider === 'google' && <div className="text-[10px] text-slate-600 mt-1">Get your key at <a href="https://aistudio.google.com" target="_blank" rel="noreferrer" className="text-orange-400 hover:underline">aistudio.google.com</a></div>}
        </Field>
        <Field label="AI Model">
          <div className="space-y-1">
            <input
              value={form.aiModel}
              onChange={e => {
                update('aiModel', e.target.value)
                setAiTestResult(null)
              }}
              placeholder={currentProvider.defaultModel}
              className="settings-input"
            />
            <div className="text-[10px] text-slate-600">You can paste any provider model ID returned by Test Connection.</div>
          </div>
        </Field>
        {form.aiProvider === 'custom' && (
          <Field label="AI Base URL" hint="OpenAI-compatible endpoint (required for custom provider)">
            <input
              value={form.aiBaseUrl}
              onChange={e => {
                update('aiBaseUrl', e.target.value)
                setAiTestResult(null)
              }}
              placeholder="https://api.example.com/v1"
              className="settings-input"
            />
          </Field>
        )}
        <Field label="Test AI Connection" hint="Checks provider key and model reachability">
          <div className="space-y-2">
            <button
              onClick={testAiConnection}
              disabled={testingAi || !form.aiApiKey || (form.aiProvider === 'custom' && !form.aiBaseUrl.trim())}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-700/50 border border-slate-600/40 text-slate-300 text-xs font-medium hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {testingAi ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />}
              {testingAi ? 'Testing…' : 'Test Connection'}
            </button>
            {aiTestResult && (
              <div className={`flex items-start gap-1.5 text-[11px] ${aiTestResult.kind === 'success' ? 'text-green-400' : aiTestResult.kind === 'warning' ? 'text-amber-400' : 'text-red-400'}`}>
                {aiTestResult.kind === 'success'
                  ? <CheckCircle size={11} className="shrink-0 mt-0.5" />
                  : aiTestResult.kind === 'warning'
                    ? <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                    : <XCircle size={11} className="shrink-0 mt-0.5" />}
                <span>{aiTestResult.msg}</span>
              </div>
            )}
          </div>
        </Field>
        {/* Usage stats */}
        {usage?.today && (
          <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-300">Today&apos;s Usage</span>
              <button type="button" aria-label="Refresh usage" onClick={() => refreshUsage()} className="text-slate-600 hover:text-slate-400"><RefreshCw size={11} /></button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Requests', value: usage.today.requests },
                { label: 'Prompt Tokens', value: usage.today.promptTokens.toLocaleString() },
                { label: 'Completion', value: usage.today.completionTokens.toLocaleString() },
              ].map(stat => (
                <div key={stat.label} className="bg-slate-800/60 rounded-lg p-2 text-center">
                  <div className="text-sm font-bold text-white">{stat.value}</div>
                  <div className="text-[9px] text-slate-500">{stat.label}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 text-[10px] text-slate-400">
              <span>Total tokens today: {usage.today.totalTokens.toLocaleString()}</span>
              <span>All-time tokens: {usage.allTime.totalTokens.toLocaleString()}</span>
            </div>
            <div className="border-t border-slate-800 pt-2">
              <h3 className="text-[11px] font-medium text-slate-300">Last 7 days by model (UTC)</h3>
              {usage.recentByModel?.length ? (
                <ul className="mt-1 divide-y divide-slate-800">
                  {usage.recentByModel.map(row => (
                    <li key={JSON.stringify([row.date, row.provider, row.model])} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-1.5 text-[11px]">
                      <div className="min-w-0">
                        <time dateTime={row.date} className="mr-2 text-slate-400">{row.date}</time>
                        <span className="break-all text-slate-300">
                          {row.model ? `${AI_PROVIDERS.find(p => p.id === row.provider)?.label.replace(' (Recommended)', '') ?? row.provider} / ${row.model}` : 'Unattributed (older usage)'}
                        </span>
                      </div>
                      <span className="shrink-0 text-slate-400">{row.requests.toLocaleString()} req · {row.totalTokens.toLocaleString()} tok</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-[11px] text-slate-400">No recorded usage in the last 7 days.</p>
              )}
            </div>
          </div>
        )}
      </Section>

      )}

      {/* General */}
      {tab === 'general' && (
      <Section icon={SettingsIcon} title="General" subtitle="Dashboard preferences">
        <Field label="Default Refresh Interval (seconds)">
          <input type="number" value={form.defaultRefreshInterval} onChange={e => update('defaultRefreshInterval', +e.target.value)}
            className="settings-input w-24" min={5} max={300} step={5} />
        </Field>
      </Section>
      )}

      {/* Audit Log */}
      {tab === 'audit' && (
      <Section icon={Shield} title="Audit Log" subtitle="Who did what, and when (last 100 entries)">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] text-slate-500">{auditLog.length} entries</span>
          <button onClick={() => refreshAudit()} className="text-slate-600 hover:text-slate-400 flex items-center gap-1 text-[11px]">
            <RefreshCw size={11} /> Refresh
          </button>
        </div>
        {auditLog.length === 0
          ? <div className="text-xs text-slate-600 text-center py-4">No audit entries yet — actions will appear here.</div>
          : <div tabIndex={0} aria-label="Audit log entries" className="max-h-96 overflow-auto">
            <table aria-label="Audit Log" className="w-full min-w-[48rem] text-left text-[11px]">
              <thead className="sticky top-0 bg-slate-900 text-slate-400">
                <tr>
                  <th scope="col" className="p-2">Time</th>
                  <th scope="col" className="p-2">Action</th>
                  <th scope="col" className="p-2">Detail</th>
                  <th scope="col" className="p-2">Actor</th>
                  <th scope="col" className="p-2">IP address</th>
                </tr>
              </thead>
              <tbody>
                {auditLog.map((e, i) => (
                  <tr key={i} className="border-t border-slate-800 bg-slate-900/50 align-top">
                    <td className="whitespace-nowrap p-2 text-slate-500" title={e.ts}>
                      {new Date(e.ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </td>
                    <td className={`p-2 font-mono ${ACTION_COLOR[e.action] ?? 'text-slate-400'}`}>{e.action}</td>
                    <td className="min-w-48 break-words p-2 text-slate-300">{e.detail}</td>
                    <td className="break-all p-2 text-slate-500">{e.actor}</td>
                    <td className="whitespace-nowrap p-2 text-slate-500">{e.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        }
      </Section>
      )}

      {tab === 'about' && <AboutPanel />}

      {/* Save */}
      {FORM_TABS.includes(tab) && (
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={saving}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-white text-sm font-medium">
          <Save size={14} />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
        {saved && <span className="text-xs text-green-400">Settings saved!</span>}
        {saveError && <span className="text-xs text-red-400">Save failed: {saveError}</span>}
      </div>
      )}
    </div>
  )
}

function Section({ icon: Icon, title, subtitle, children }: { icon: React.ComponentType<{size?:number;className?:string}>; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="bg-[#111827] border border-slate-800/60 rounded-2xl overflow-hidden">
      <div className="flex items-center gap-2 p-4 border-b border-slate-800">
        <Icon size={14} className="text-orange-400" />
        <div>
          <div className="text-sm font-bold text-white">{title}</div>
          <div className="text-[10px] text-slate-500">{subtitle}</div>
        </div>
      </div>
      <div className="p-4 space-y-3">{children}</div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start gap-2">
      <div className="sm:w-48 shrink-0">
        <label className="text-xs text-slate-400">{label}</label>
        {hint && <div className="text-[10px] text-slate-600 mt-0.5">{hint}</div>}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  )
}

