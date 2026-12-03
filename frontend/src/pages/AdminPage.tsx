import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { formatTicketLabel } from '../components/common/TicketBadges'
import { getApiErrorMessage } from '../services/apiClient'
import { getSupportDashboard } from '../services/dashboard.service'
import { getSupportSettings, updateCategoryPriority, updateReopenSettings, updateTATHours } from '../services/supportSettings.service'
import type { SupportDashboardMetrics } from '../types/dashboard'
import type { SupportSettings } from '../types/supportSettings'
import type { TicketCategory, TicketPriority } from '../types/tickets'

const categories: TicketCategory[] = ['PAYMENT', 'PROFILE_CHANGE', 'SURVEY_ISSUE', 'ELIGIBILITY', 'OTHER']
const priorities: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH']

const metrics: { key: keyof Pick<SupportDashboardMetrics, 'open_ticket_count' | 'overdue_unresolved_count' | 'escalated_ticket_count' | 'tickets_resolved_today' | 'average_resolution_hours'>; label: string; description: string; format?: (value: number | null) => string }[] = [
  { key: 'open_ticket_count', label: 'Open tickets', description: 'Currently open, in progress, or reopened' },
  { key: 'overdue_unresolved_count', label: 'Overdue unresolved', description: 'Unresolved tickets past their SLA' },
  { key: 'escalated_ticket_count', label: 'Escalated tickets', description: 'Tickets requiring leadership attention' },
  { key: 'tickets_resolved_today', label: 'Resolved today', description: 'Resolved in the India calendar day' },
  { key: 'average_resolution_hours', label: 'Average resolution time', description: 'Active SLA time across resolved cycles', format: (value) => value === null ? 'Unavailable' : `${value.toLocaleString()} hrs` },
]

function hasUnsavedIntegerDraft(draft: string, savedValue: number): boolean {
  if (!/^\d+$/.test(draft) || !Number.isSafeInteger(Number(draft))) return draft !== String(savedValue)
  return Number(draft) !== savedValue
}

export default function AdminPage() {
  const { user, logout } = useAuth()
  const [dashboard, setDashboard] = useState<SupportDashboardMetrics | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [settings, setSettings] = useState<SupportSettings | null>(null)
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [settingsRetryKey, setSettingsRetryKey] = useState(0)
  const [settingsRefreshing, setSettingsRefreshing] = useState(false)
  const [settingsRefreshFeedback, setSettingsRefreshFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [draftPriorities, setDraftPriorities] = useState<Partial<Record<TicketCategory, TicketPriority>>>({})
  const [savingCategories, setSavingCategories] = useState<Partial<Record<TicketCategory, boolean>>>({})
  const [categoryErrors, setCategoryErrors] = useState<Partial<Record<TicketCategory, string>>>({})
  const [categorySuccess, setCategorySuccess] = useState<Partial<Record<TicketCategory, string>>>({})
  const savingCategoryRef = useRef(new Set<TicketCategory>())
  const [draftTATHours, setDraftTATHours] = useState<Partial<Record<TicketPriority, string>>>({})
  const [savingTAT, setSavingTAT] = useState<Partial<Record<TicketPriority, boolean>>>({})
  const [tatErrors, setTATErrors] = useState<Partial<Record<TicketPriority, string>>>({})
  const [tatSuccess, setTATSuccess] = useState<Partial<Record<TicketPriority, string>>>({})
  const savingTATRef = useRef(new Set<TicketPriority>())
  const [draftReopenWindow, setDraftReopenWindow] = useState('')
  const [draftMaxReopens, setDraftMaxReopens] = useState('')
  const [savingReopenSettings, setSavingReopenSettings] = useState(false)
  const [reopenError, setReopenError] = useState<string | null>(null)
  const [reopenSuccess, setReopenSuccess] = useState<string | null>(null)
  const savingReopenRef = useRef(false)
  const settingsRef = useRef<SupportSettings | null>(null)
  const draftPrioritiesRef = useRef<Partial<Record<TicketCategory, TicketPriority>>>({})
  const draftTATHoursRef = useRef<Partial<Record<TicketPriority, string>>>({})
  const draftReopenWindowRef = useRef('')
  const draftMaxReopensRef = useRef('')
  const settingsRefreshRef = useRef(false)

  useEffect(() => {
    let active = true
    setIsLoading(true)
    setError(null)
    getSupportDashboard()
      .then((result) => { if (active) setDashboard(result) })
      .catch((requestError: unknown) => { if (active) setError(getApiErrorMessage(requestError)) })
      .finally(() => {
        if (active) {
          setIsLoading(false)
          setIsRefreshing(false)
        }
      })
    return () => { active = false }
  }, [refreshKey])

  useEffect(() => {
    let active = true
    setSettingsLoading(true)
    setSettingsError(null)
    getSupportSettings()
      .then((result) => {
        if (!active) return
        settingsRef.current = result
        const nextPriorities = result.category_priorities
        const nextTATHours = Object.fromEntries(priorities.map((priority) => [priority, String(result.tat_hours[priority])])) as Record<TicketPriority, string>
        const nextReopenWindow = String(result.reopen_window_days)
        const nextMaxReopens = String(result.max_reopens)
        draftPrioritiesRef.current = nextPriorities
        draftTATHoursRef.current = nextTATHours
        draftReopenWindowRef.current = nextReopenWindow
        draftMaxReopensRef.current = nextMaxReopens
        setSettings(result)
        setDraftPriorities(nextPriorities)
        setDraftTATHours(nextTATHours)
        setDraftReopenWindow(nextReopenWindow)
        setDraftMaxReopens(nextMaxReopens)
      })
      .catch((requestError: unknown) => {
        if (active) setSettingsError(getApiErrorMessage(requestError))
      })
      .finally(() => { if (active) setSettingsLoading(false) })
    return () => { active = false }
  }, [settingsRetryKey])

  const refresh = () => {
    if (isLoading) return
    setIsRefreshing(true)
    setRefreshKey((value) => value + 1)
  }

  const refreshSettings = async () => {
    if (
      settingsRefreshRef.current ||
      settingsLoading ||
      savingCategoryRef.current.size > 0 ||
      savingTATRef.current.size > 0 ||
      savingReopenRef.current
    ) return
    settingsRefreshRef.current = true
    setSettingsRefreshing(true)
    setSettingsRefreshFeedback(null)
    try {
      const latestSettings = await getSupportSettings()
      const previousSettings = settingsRef.current
      const nextPriorities = { ...draftPrioritiesRef.current }
      const nextTATHours = { ...draftTATHoursRef.current }

      for (const category of categories) {
        const savedValue = previousSettings?.category_priorities[category]
        if (savedValue === undefined || nextPriorities[category] === undefined || nextPriorities[category] === savedValue) {
          nextPriorities[category] = latestSettings.category_priorities[category]
        }
      }
      for (const priority of priorities) {
        const savedValue = previousSettings?.tat_hours[priority]
        const draftValue = nextTATHours[priority]
        if (savedValue === undefined || draftValue === undefined || draftValue === String(savedValue)) {
          nextTATHours[priority] = String(latestSettings.tat_hours[priority])
        }
      }

      const savedWindow = previousSettings?.reopen_window_days
      const savedMaxReopens = previousSettings?.max_reopens
      const nextReopenWindow = savedWindow === undefined || !hasUnsavedIntegerDraft(draftReopenWindowRef.current, savedWindow)
        ? String(latestSettings.reopen_window_days)
        : draftReopenWindowRef.current
      const nextMaxReopens = savedMaxReopens === undefined || !hasUnsavedIntegerDraft(draftMaxReopensRef.current, savedMaxReopens)
        ? String(latestSettings.max_reopens)
        : draftMaxReopensRef.current

      settingsRef.current = latestSettings
      draftPrioritiesRef.current = nextPriorities
      draftTATHoursRef.current = nextTATHours
      draftReopenWindowRef.current = nextReopenWindow
      draftMaxReopensRef.current = nextMaxReopens
      setSettings(latestSettings)
      setDraftPriorities(nextPriorities)
      setDraftTATHours(nextTATHours)
      setDraftReopenWindow(nextReopenWindow)
      setDraftMaxReopens(nextMaxReopens)
      setSettingsError(null)
      setSettingsRefreshFeedback({ type: 'success', message: 'Settings refreshed. Unsaved changes were preserved.' })
    } catch (requestError: unknown) {
      setSettingsRefreshFeedback({ type: 'error', message: `Could not refresh settings: ${getApiErrorMessage(requestError)}` })
    } finally {
      settingsRefreshRef.current = false
      setSettingsRefreshing(false)
    }
  }

  const saveCategoryPriority = async (category: TicketCategory) => {
    if (!settings || settingsRefreshRef.current || savingCategoryRef.current.has(category)) return
    const selectedPriority = draftPriorities[category]
    if (!selectedPriority || selectedPriority === settings.category_priorities[category]) return

    savingCategoryRef.current.add(category)
    setSavingCategories((current) => ({ ...current, [category]: true }))
    setCategoryErrors((current) => ({ ...current, [category]: undefined }))
    setCategorySuccess((current) => ({ ...current, [category]: undefined }))
    try {
      const updatedSettings = await updateCategoryPriority(category, { default_priority: selectedPriority })
      const savedPriority = updatedSettings.category_priorities[category]
      const currentSettings = settingsRef.current
      if (currentSettings) settingsRef.current = {
        ...currentSettings,
        category_priorities: { ...currentSettings.category_priorities, [category]: savedPriority },
      }
      draftPrioritiesRef.current = { ...draftPrioritiesRef.current, [category]: savedPriority }
      setSettings((current) => current ? {
        ...current,
        category_priorities: {
          ...current.category_priorities,
          [category]: savedPriority,
        },
      } : current)
      setDraftPriorities((current) => ({ ...current, [category]: savedPriority }))
      setCategorySuccess((current) => ({ ...current, [category]: `${formatTicketLabel(category)} priority saved as ${savedPriority}.` }))
    } catch (requestError: unknown) {
      setCategoryErrors((current) => ({ ...current, [category]: getApiErrorMessage(requestError) }))
    } finally {
      savingCategoryRef.current.delete(category)
      setSavingCategories((current) => ({ ...current, [category]: false }))
    }
  }

  const saveTATHours = async (priority: TicketPriority) => {
    if (!settings || settingsRefreshRef.current || savingTATRef.current.has(priority)) return
    const draft = draftTATHours[priority] ?? ''
    if (!/^[1-9]\d*$/.test(draft)) return
    const hours = Number(draft)
    if (!Number.isSafeInteger(hours) || hours === settings.tat_hours[priority]) return

    savingTATRef.current.add(priority)
    setSavingTAT((current) => ({ ...current, [priority]: true }))
    setTATErrors((current) => ({ ...current, [priority]: undefined }))
    setTATSuccess((current) => ({ ...current, [priority]: undefined }))
    try {
      const updatedSettings = await updateTATHours(priority, { resolution_hours: hours })
      const savedHours = updatedSettings.tat_hours[priority]
      const currentSettings = settingsRef.current
      if (currentSettings) settingsRef.current = {
        ...currentSettings,
        tat_hours: { ...currentSettings.tat_hours, [priority]: savedHours },
      }
      draftTATHoursRef.current = { ...draftTATHoursRef.current, [priority]: String(savedHours) }
      setSettings((current) => current ? {
        ...current,
        tat_hours: {
          ...current.tat_hours,
          [priority]: savedHours,
        },
      } : current)
      setDraftTATHours((current) => ({ ...current, [priority]: String(savedHours) }))
      setTATSuccess((current) => ({ ...current, [priority]: `${priority} resolution time saved as ${savedHours} hours.` }))
    } catch (requestError: unknown) {
      setTATErrors((current) => ({ ...current, [priority]: getApiErrorMessage(requestError) }))
    } finally {
      savingTATRef.current.delete(priority)
      setSavingTAT((current) => ({ ...current, [priority]: false }))
    }
  }

  const parsedReopenWindow = Number(draftReopenWindow)
  const parsedMaxReopens = Number(draftMaxReopens)
  const isReopenWindowValid = /^\d+$/.test(draftReopenWindow) && Number.isSafeInteger(parsedReopenWindow)
  const isMaxReopensValid = /^\d+$/.test(draftMaxReopens) && Number.isSafeInteger(parsedMaxReopens)
  const isReopenPolicyValid = isReopenWindowValid && isMaxReopensValid
  const isReopenPolicyDirty = Boolean(settings && isReopenPolicyValid && (
    parsedReopenWindow !== settings.reopen_window_days || parsedMaxReopens !== settings.max_reopens
  ))
  const reopenWindowValidationError = draftReopenWindow.length === 0
    ? 'Enter a number of days.'
    : !/^\d+$/.test(draftReopenWindow)
      ? 'Enter a non-negative whole number of days.'
      : !Number.isSafeInteger(parsedReopenWindow)
        ? 'Enter a smaller whole number of days.'
        : null
  const maxReopensValidationError = draftMaxReopens.length === 0
    ? 'Enter a maximum number of reopens.'
    : !/^\d+$/.test(draftMaxReopens)
      ? 'Enter a non-negative whole number.'
      : !Number.isSafeInteger(parsedMaxReopens)
        ? 'Enter a smaller whole number.'
        : null

  const saveReopenSettings = async () => {
    if (!settings || settingsRefreshRef.current || !isReopenPolicyDirty || savingReopenRef.current) return
    savingReopenRef.current = true
    setSavingReopenSettings(true)
    setReopenError(null)
    setReopenSuccess(null)
    try {
      const updatedSettings = await updateReopenSettings({
        reopen_window_days: parsedReopenWindow,
        max_reopens: parsedMaxReopens,
      })
      const currentSettings = settingsRef.current
      if (currentSettings) settingsRef.current = {
        ...currentSettings,
        reopen_window_days: updatedSettings.reopen_window_days,
        max_reopens: updatedSettings.max_reopens,
      }
      draftReopenWindowRef.current = String(updatedSettings.reopen_window_days)
      draftMaxReopensRef.current = String(updatedSettings.max_reopens)
      setSettings((current) => current ? {
        ...current,
        reopen_window_days: updatedSettings.reopen_window_days,
        max_reopens: updatedSettings.max_reopens,
      } : current)
      setDraftReopenWindow(String(updatedSettings.reopen_window_days))
      setDraftMaxReopens(String(updatedSettings.max_reopens))
      setReopenSuccess('Reopening policy saved.')
    } catch (requestError: unknown) {
      setReopenError(getApiErrorMessage(requestError))
    } finally {
      savingReopenRef.current = false
      setSavingReopenSettings(false)
    }
  }

  const hasSettingsSaveInProgress = savingCategoryRef.current.size > 0 || savingTATRef.current.size > 0 || savingReopenRef.current

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 sm:py-9">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-col gap-4 rounded-2xl bg-emerald-950 px-5 py-6 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">Concave Insights · Support Desk</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Support Head dashboard</h1>
            <p className="mt-2 text-sm text-emerald-100">Monitor ticket volume, service levels, and resolution performance.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="hidden text-sm text-emerald-100 sm:inline">{user?.name}</span>
            <button type="button" aria-label="Refresh dashboard" disabled={isLoading || isRefreshing} onClick={refresh} className="min-h-10 rounded-lg border border-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50">{isRefreshing ? 'Refreshing…' : 'Refresh'}</button>
            <button type="button" disabled={settingsLoading || settingsRefreshing || hasSettingsSaveInProgress} onClick={() => { void refreshSettings() }} className="min-h-10 rounded-lg border border-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50">{settingsRefreshing ? 'Refreshing settings…' : 'Refresh settings'}</button>
            <button type="button" onClick={logout} className="min-h-10 rounded-lg border border-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">Sign out</button>
          </div>
        </header>

        {error && <div role="alert" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-900"><p className="font-semibold">We couldn’t load the dashboard.</p><p className="mt-1">{error}</p><button type="button" onClick={refresh} disabled={isLoading} className="mt-3 min-h-10 rounded-lg border border-rose-300 px-4 font-semibold hover:bg-rose-100 disabled:opacity-50">Try again</button></div>}

        <section aria-labelledby="metrics-heading" className="mt-7">
          <div className="mb-3"><p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Service snapshot</p><h2 id="metrics-heading" className="mt-1 text-xl font-semibold text-slate-950">Ticket metrics</h2></div>
          {isLoading && !dashboard ? <div role="status" className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-600">Loading dashboard metrics…</div> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{metrics.map((metric) => {
            const value = dashboard?.[metric.key] ?? null
            return <article key={metric.key} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-label={metric.label}>
              <h3 className="text-sm font-medium text-slate-600">{metric.label}</h3>
              <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{isLoading && !dashboard ? '—' : metric.format ? metric.format(value) : value ?? '—'}</p>
              <p className="mt-2 text-xs leading-5 text-slate-500">{metric.description}</p>
            </article>
          })}</div>}
        </section>

        <section aria-labelledby="category-heading" className="mt-8 rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-5 sm:px-6"><p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Open workload</p><h2 id="category-heading" className="mt-1 text-xl font-semibold text-slate-950">Tickets by category</h2><p className="mt-1 text-sm text-slate-500">Open, in progress, and reopened tickets in each category.</p></div>
          {error ? (
            <div role="alert" className="px-5 py-10 text-center text-sm text-rose-700">Category distribution is unavailable because dashboard data could not be loaded.</div>
          ) : isLoading && !dashboard ? (
            <div role="status" className="px-5 py-10 text-center text-sm text-slate-600">Loading category distribution…</div>
          ) : dashboard ? (
            <ul className="grid gap-px bg-slate-100 sm:grid-cols-2 lg:grid-cols-5" aria-label="Ticket counts by category">{categories.map((category) => {
            const count = dashboard?.tickets_by_category[category] ?? 0
            const maxCount = Math.max(1, ...categories.map((item) => dashboard?.tickets_by_category[item] ?? 0))
            return <li key={category} className="bg-white p-5 sm:p-6"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-medium text-slate-700">{formatTicketLabel(category)}</h3><span className="text-lg font-semibold tabular-nums text-slate-950">{count}</span></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${count} tickets in ${formatTicketLabel(category)}`}><div className="h-full rounded-full bg-emerald-700" style={{ width: `${(count / maxCount) * 100}%` }} /></div></li>
          })}</ul>
          ) : null}
        </section>

        {settingsRefreshFeedback && <p className={`mt-6 rounded-xl border px-5 py-4 text-sm ${settingsRefreshFeedback.type === 'error' ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`} role={settingsRefreshFeedback.type === 'error' ? 'alert' : 'status'}>{settingsRefreshFeedback.message}</p>}

        <section aria-labelledby="configuration-heading" className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Ticket configuration</p>
            <h2 id="configuration-heading" className="mt-1 text-xl font-semibold text-slate-950">Category priority</h2>
            <p className="mt-1 text-sm text-slate-500">Set the default priority applied to new tickets in each category.</p>
          </div>
          {settingsError ? (
            <div role="alert" className="px-5 py-10 text-center">
              <p className="font-medium text-slate-900">We couldn’t load category settings.</p>
              <p className="mt-2 text-sm text-slate-600">{settingsError}</p>
              <button type="button" onClick={() => setSettingsRetryKey((value) => value + 1)} disabled={settingsLoading} className="mt-4 min-h-10 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50">Try again</button>
            </div>
          ) : settingsLoading && !settings ? (
            <div role="status" className="px-5 py-10 text-center text-sm text-slate-600">Loading category settings…</div>
          ) : settings ? (
            <ul className="divide-y divide-slate-200" aria-label="Category priority settings">
              {categories.map((category) => {
                const savedPriority = settings.category_priorities[category]
                const selectedPriority = draftPriorities[category] ?? savedPriority
                const isDirty = selectedPriority !== savedPriority
                const isSaving = Boolean(savingCategories[category])
                const selectId = `priority-${category.toLowerCase()}`
                return <li key={category} className="grid gap-4 px-5 py-5 sm:grid-cols-[minmax(0,1fr)_minmax(180px,0.6fr)_auto] sm:items-center sm:px-6">
                  <div>
                    <h3 className="font-semibold text-slate-900">{formatTicketLabel(category)}</h3>
                    <p className="mt-1 text-sm text-slate-500">Saved default: <span className="font-medium text-slate-700">{savedPriority}</span></p>
                  </div>
                  <div>
                    <label htmlFor={selectId} className="mb-1 block text-sm font-medium text-slate-700">Default priority</label>
                    <select id={selectId} value={selectedPriority} disabled={isSaving} onChange={(event) => {
                      const priority = event.target.value as TicketPriority
                      draftPrioritiesRef.current = { ...draftPrioritiesRef.current, [category]: priority }
                      setDraftPriorities((current) => ({ ...current, [category]: priority }))
                      setCategoryErrors((current) => ({ ...current, [category]: undefined }))
                      setCategorySuccess((current) => ({ ...current, [category]: undefined }))
                    }} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:bg-slate-100">
                      {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                    <span className={`text-xs font-medium ${isDirty ? 'text-amber-800' : 'text-slate-500'}`} aria-live="polite">{isDirty ? 'Unsaved changes' : 'Saved'}</span>
                    <button type="button" disabled={!isDirty || isSaving || settingsRefreshing} onClick={() => { void saveCategoryPriority(category) }} className="min-h-11 rounded-lg bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">{isSaving ? 'Saving…' : 'Save'}</button>
                  </div>
                  {(categoryErrors[category] || categorySuccess[category]) && <p className={`sm:col-span-3 text-sm ${categoryErrors[category] ? 'text-rose-700' : 'text-emerald-800'}`} role={categoryErrors[category] ? 'alert' : 'status'}>{categoryErrors[category] ? `Could not save: ${categoryErrors[category]}` : categorySuccess[category]}</p>}
                </li>
              })}
            </ul>
          ) : null}
        </section>

        <section aria-labelledby="tat-heading" className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Ticket configuration</p>
            <h2 id="tat-heading" className="mt-1 text-xl font-semibold text-slate-950">Priority-based resolution time</h2>
            <p className="mt-1 text-sm text-slate-500">Set the target resolution time in hours for each ticket priority.</p>
          </div>
          {settingsError ? (
            <div role="alert" className="px-5 py-10 text-center">
              <p className="font-medium text-slate-900">Priority resolution times are unavailable until settings load.</p>
              <p className="mt-2 text-sm text-slate-600">{settingsError}</p>
              <button type="button" onClick={() => setSettingsRetryKey((value) => value + 1)} disabled={settingsLoading} className="mt-4 min-h-10 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50">Try again</button>
            </div>
          ) : settingsLoading && !settings ? (
            <div role="status" className="px-5 py-10 text-center text-sm text-slate-600">Loading priority resolution times…</div>
          ) : settings ? (
            <ul className="divide-y divide-slate-200" aria-label="Priority resolution time settings">
              {priorities.map((priority) => {
                const savedHours = settings.tat_hours[priority]
                const draft = draftTATHours[priority] ?? String(savedHours)
                const parsedHours = Number(draft)
                const isValid = /^[1-9]\d*$/.test(draft) && Number.isSafeInteger(parsedHours)
                const hasChanges = draft !== String(savedHours)
                const isDirty = isValid && parsedHours !== savedHours
                const validationError = draft.length === 0 ? 'Enter a number of hours.' : !/^[1-9]\d*$/.test(draft) ? 'Enter a positive whole number of hours.' : !Number.isSafeInteger(parsedHours) ? 'Enter a smaller whole number of hours.' : null
                const isSaving = Boolean(savingTAT[priority])
                const inputId = `tat-hours-${priority.toLowerCase()}`
                return <li key={priority} className="grid gap-4 px-5 py-5 sm:grid-cols-[minmax(0,1fr)_minmax(180px,0.6fr)_auto] sm:items-center sm:px-6">
                  <div>
                    <h3 className="font-semibold text-slate-900">{priority} priority</h3>
                    <p className="mt-1 text-sm text-slate-500">Saved resolution time: <span className="font-medium text-slate-700">{savedHours} hours</span></p>
                  </div>
                  <div>
                    <label htmlFor={inputId} className="mb-1 block text-sm font-medium text-slate-700">Resolution time (hours)</label>
                    <input id={inputId} type="number" min="1" step="1" inputMode="numeric" value={draft} disabled={isSaving} aria-invalid={Boolean(validationError)} aria-describedby={`${inputId}-hint${validationError ? ` ${inputId}-error` : ''}`} onChange={(event) => {
                      draftTATHoursRef.current = { ...draftTATHoursRef.current, [priority]: event.target.value }
                      setDraftTATHours((current) => ({ ...current, [priority]: event.target.value }))
                      setTATErrors((current) => ({ ...current, [priority]: undefined }))
                      setTATSuccess((current) => ({ ...current, [priority]: undefined }))
                    }} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:bg-slate-100" />
                    <p id={`${inputId}-hint`} className="mt-1 text-xs text-slate-500">Use a positive whole number of hours.</p>
                    {validationError && <p id={`${inputId}-error`} className="mt-1 text-xs text-rose-700">{validationError}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                    <span className={`text-xs font-medium ${validationError && hasChanges ? 'text-rose-700' : hasChanges ? 'text-amber-800' : 'text-slate-500'}`} aria-live="polite">{validationError && hasChanges ? 'Invalid value' : hasChanges ? 'Unsaved changes' : 'Saved'}</span>
                    <button type="button" disabled={!isDirty || isSaving || settingsRefreshing} onClick={() => { void saveTATHours(priority) }} className="min-h-11 rounded-lg bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">{isSaving ? 'Saving…' : 'Save'}</button>
                  </div>
                  {(tatErrors[priority] || tatSuccess[priority]) && <p className={`sm:col-span-3 text-sm ${tatErrors[priority] ? 'text-rose-700' : 'text-emerald-800'}`} role={tatErrors[priority] ? 'alert' : 'status'}>{tatErrors[priority] ? `Could not save: ${tatErrors[priority]}` : tatSuccess[priority]}</p>}
                </li>
              })}
            </ul>
          ) : null}
        </section>

        <section aria-labelledby="reopen-heading" className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Ticket configuration</p>
            <h2 id="reopen-heading" className="mt-1 text-xl font-semibold text-slate-950">Reopening policy</h2>
            <p className="mt-1 text-sm text-slate-500">Control when and how often members can reopen a resolved ticket.</p>
          </div>
          {settingsError ? (
            <div role="alert" className="px-5 py-10 text-center">
              <p className="font-medium text-slate-900">Reopening policy is unavailable until settings load.</p>
              <p className="mt-2 text-sm text-slate-600">{settingsError}</p>
              <button type="button" onClick={() => setSettingsRetryKey((value) => value + 1)} disabled={settingsLoading} className="mt-4 min-h-10 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50">Try again</button>
            </div>
          ) : settingsLoading && !settings ? (
            <div role="status" className="px-5 py-10 text-center text-sm text-slate-600">Loading reopening policy…</div>
          ) : settings ? (
            <div className="p-5 sm:p-6">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="reopen-window-days" className="mb-1 block text-sm font-medium text-slate-700">Reopening window (days)</label>
                  <p id="reopen-window-days-hint" className="mb-2 text-xs leading-5 text-slate-500">Number of days after resolution during which a ticket may be reopened. Zero disables the time window.</p>
                  <input id="reopen-window-days" type="number" min="0" step="1" inputMode="numeric" value={draftReopenWindow} disabled={savingReopenSettings} aria-invalid={Boolean(reopenWindowValidationError)} aria-describedby={`reopen-window-days-hint${reopenWindowValidationError ? ' reopen-window-days-error' : ''}`} onChange={(event) => {
                    draftReopenWindowRef.current = event.target.value
                    setDraftReopenWindow(event.target.value)
                    setReopenError(null)
                    setReopenSuccess(null)
                  }} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:bg-slate-100" />
                  {reopenWindowValidationError && <p id="reopen-window-days-error" className="mt-1 text-xs text-rose-700">{reopenWindowValidationError}</p>}
                </div>
                <div>
                  <label htmlFor="max-reopens" className="mb-1 block text-sm font-medium text-slate-700">Maximum reopens</label>
                  <p id="max-reopens-hint" className="mb-2 text-xs leading-5 text-slate-500">Maximum number of times a ticket may be reopened. Zero prevents reopening.</p>
                  <input id="max-reopens" type="number" min="0" step="1" inputMode="numeric" value={draftMaxReopens} disabled={savingReopenSettings} aria-invalid={Boolean(maxReopensValidationError)} aria-describedby={`max-reopens-hint${maxReopensValidationError ? ' max-reopens-error' : ''}`} onChange={(event) => {
                    draftMaxReopensRef.current = event.target.value
                    setDraftMaxReopens(event.target.value)
                    setReopenError(null)
                    setReopenSuccess(null)
                  }} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:bg-slate-100" />
                  {maxReopensValidationError && <p id="max-reopens-error" className="mt-1 text-xs text-rose-700">{maxReopensValidationError}</p>}
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div>
                  <p className={`text-sm font-medium ${isReopenPolicyValid ? isReopenPolicyDirty ? 'text-amber-800' : 'text-slate-600' : 'text-rose-700'}`} aria-live="polite">{!isReopenPolicyValid ? 'Invalid values' : isReopenPolicyDirty ? 'Unsaved changes' : 'Saved'}</p>
                  <p className="mt-1 text-xs text-slate-500">Saved policy: {settings.reopen_window_days} days · {settings.max_reopens} maximum reopens</p>
                </div>
                <button type="button" disabled={!isReopenPolicyDirty || !isReopenPolicyValid || savingReopenSettings || settingsRefreshing} onClick={() => { void saveReopenSettings() }} className="min-h-11 rounded-lg bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">{savingReopenSettings ? 'Saving…' : 'Save reopening policy'}</button>
              </div>
              {reopenError && <p className="mt-3 text-sm text-rose-700" role="alert">Could not save reopening policy: {reopenError}</p>}
              {reopenSuccess && <p className="mt-3 text-sm text-emerald-800" role="status">{reopenSuccess}</p>}
            </div>
          ) : null}
        </section>
        {isRefreshing && <p className="sr-only" role="status">Refreshing dashboard data</p>}
      </div>
    </main>
  )
}
