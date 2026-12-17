import { useMemo, useState } from 'react'
import {
  addDays,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isValid,
  parse,
  parseISO,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
  subMonths,
  subWeeks,
} from 'date-fns'
import type { DateRange } from 'react-day-picker'
import { CalendarDays, ChevronDown, Funnel, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

type DateRangePreset =
  | 'custom'
  | 'today'
  | 'last30Days'
  | 'last90Days'
  | 'last365Days'
  | 'thisWeek'
  | 'lastWeek'
  | 'thisMonth'
  | 'lastMonth'
  | 'yearToDate'
  | 'next7Days'
  | 'next30Days'
  | 'next90Days'
  | 'next365Days'
  | 'restOfMonth'

export interface DateRangeValue {
  fromDate: string
  toDate: string
}

interface DateRangeFilterProps {
  value: DateRangeValue
  onChange: (next: DateRangeValue) => void
  onDone?: (value: DateRangeValue) => void
  className?: string
  inputClassName?: string
  selectClassName?: string
  showLabels?: boolean
  showToday?: boolean
  futureOnly?: boolean
  maxDate?: string
  modal?: boolean
}

const PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'custom', label: 'Custom Range' },
  { id: 'today', label: 'Today' },
  { id: 'last30Days', label: 'Last 30 days' },
  { id: 'last90Days', label: 'Last 90 days' },
  { id: 'last365Days', label: 'Last 365 days' },
  { id: 'thisWeek', label: 'This week' },
  { id: 'lastWeek', label: 'Last week' },
  { id: 'thisMonth', label: 'This month' },
  { id: 'lastMonth', label: 'Last month' },
  { id: 'yearToDate', label: 'Year to date' },
]

const FUTURE_PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'custom', label: 'Custom Range' },
  { id: 'today', label: 'Today' },
  { id: 'next7Days', label: 'Next 7 days' },
  { id: 'next30Days', label: 'Next 30 days' },
  { id: 'next90Days', label: 'Next 90 days' },
  { id: 'next365Days', label: 'Next 365 days' },
  { id: 'restOfMonth', label: 'Rest of this month' },
]

function toIsoDate(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

function fromIsoDate(value: string): Date | undefined {
  if (!value) return undefined
  return parseISO(value)
}

function formatInputDate(iso: string): string {
  if (!iso) return ''
  const parsed = parseISO(iso)
  return isValid(parsed) ? format(parsed, 'MM/dd/yyyy') : iso
}

function formatMaskedDateInput(rawText: string, previousText: string): string | null {
  const trimmed = rawText.trim()
  if (!trimmed) return ''

  const isoPaste = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed)
  if (isoPaste) {
    const [, yyyy, mm, dd] = isoPaste
    const candidate = `${mm}/${dd}/${yyyy}`
    return parseTypedDate(candidate) !== null ? candidate : null
  }

  const isDeleting = rawText.length < previousText.length

  if (!isDeleting) {
    const singleMonthSlash = /^(\d)\/$/.exec(trimmed)
    if (singleMonthSlash) {
      const m = Number(singleMonthSlash[1])
      return m >= 1 ? `0${m}/` : null
    }
    const singleDaySlash = /^(\d{2})\/(\d)\/$/.exec(trimmed)
    if (singleDaySlash) {
      const m = Number(singleDaySlash[1])
      const d = Number(singleDaySlash[2])
      if (m < 1 || m > 12 || d < 1) return null
      return `${singleDaySlash[1]}/0${d}/`
    }
  }

  const digits = rawText.replace(/\D/g, '').slice(0, 8)
  if (!digits) return ''

  if (digits.length === 1 && Number(digits) > 1 && !isDeleting) {
    return `0${digits}/`
  }

  if (digits.length >= 2) {
    const month = Number(digits.slice(0, 2))
    if (month < 1 || month > 12) return null
  }

  if (digits.length === 3 && Number(digits[2]) > 3 && !isDeleting) {
    return `${digits.slice(0, 2)}/0${digits[2]}/`
  }

  if (digits.length >= 4) {
    const day = Number(digits.slice(2, 4))
    if (day < 1 || day > 31) return null
  }

  if (digits.length <= 2) {
    return !isDeleting && digits.length === 2 ? `${digits}/` : digits
  }
  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}${!isDeleting && digits.length === 4 ? '/' : ''}`
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
}

function parseTypedDate(raw: string): string | null {
  const text = raw.trim()
  if (!text) return ''
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(text)) return null

  const parsed = parse(text, 'MM/dd/yyyy', new Date())
  if (!isValid(parsed)) return null
  if (parsed.getFullYear() < 1900 || parsed.getFullYear() > 2100) return null
  if (format(parsed, 'MM/dd/yyyy') !== text) return null
  return toIsoDate(parsed)
}

function isSameRange(a: DateRangeValue, b: DateRangeValue): boolean {
  return a.fromDate === b.fromDate && a.toDate === b.toDate
}

function getPresetRange(preset: DateRangePreset): DateRangeValue {
  const today = new Date()
  switch (preset) {
    case 'today':
      return { fromDate: toIsoDate(today), toDate: toIsoDate(today) }
    case 'last30Days':
      return { fromDate: toIsoDate(subDays(today, 29)), toDate: toIsoDate(today) }
    case 'last90Days':
      return { fromDate: toIsoDate(subDays(today, 89)), toDate: toIsoDate(today) }
    case 'last365Days':
      return { fromDate: toIsoDate(subDays(today, 364)), toDate: toIsoDate(today) }
    case 'thisWeek': {
      const start = startOfWeek(today, { weekStartsOn: 1 })
      return { fromDate: toIsoDate(start), toDate: toIsoDate(today) }
    }
    case 'lastWeek': {
      const lastWeekRef = subWeeks(today, 1)
      const start = startOfWeek(lastWeekRef, { weekStartsOn: 1 })
      const end = endOfWeek(lastWeekRef, { weekStartsOn: 1 })
      return { fromDate: toIsoDate(start), toDate: toIsoDate(end) }
    }
    case 'thisMonth': {
      const start = startOfMonth(today)
      return { fromDate: toIsoDate(start), toDate: toIsoDate(today) }
    }
    case 'lastMonth': {
      const lastMonthRef = subMonths(today, 1)
      const start = startOfMonth(lastMonthRef)
      const end = endOfMonth(lastMonthRef)
      return { fromDate: toIsoDate(start), toDate: toIsoDate(end) }
    }
    case 'yearToDate': {
      const start = startOfYear(today)
      return { fromDate: toIsoDate(start), toDate: toIsoDate(today) }
    }
    case 'next7Days':
      return { fromDate: toIsoDate(today), toDate: toIsoDate(addDays(today, 6)) }
    case 'next30Days':
      return { fromDate: toIsoDate(today), toDate: toIsoDate(addDays(today, 29)) }
    case 'next90Days':
      return { fromDate: toIsoDate(today), toDate: toIsoDate(addDays(today, 89)) }
    case 'next365Days':
      return { fromDate: toIsoDate(today), toDate: toIsoDate(addDays(today, 364)) }
    case 'restOfMonth':
      return { fromDate: toIsoDate(today), toDate: toIsoDate(endOfMonth(today)) }
    case 'custom':
    default:
      return { fromDate: '', toDate: '' }
  }
}

export function DateRangeFilter({
  value,
  onChange,
  onDone,
  className,
  inputClassName,
  selectClassName,
  showLabels = true,
  showToday = false,
  futureOnly = false,
  maxDate,
  modal = false,
}: DateRangeFilterProps) {
  const todayIso = useMemo(() => toIsoDate(new Date()), [])
  const todayValue = useMemo(() => fromIsoDate(todayIso), [todayIso])
  const effectiveMaxDate = futureOnly ? maxDate : (maxDate || todayIso)
  const maxDateValue = useMemo(() => (effectiveMaxDate ? fromIsoDate(effectiveMaxDate) : undefined), [effectiveMaxDate])
  const activePresets = useMemo(() => (futureOnly ? FUTURE_PRESETS : PRESETS), [futureOnly])
  const [isOpen, setIsOpen] = useState(false)
  const [calendarMonth, setCalendarMonth] = useState<Date>(
    () => fromIsoDate(value.fromDate) || (futureOnly ? todayValue : maxDateValue) || new Date()
  )
  const [draftRange, setDraftRange] = useState<{ baseKey: string; from: string; to: string } | null>(null)
  const [inputError, setInputError] = useState('')

  const valueKey = `${value.fromDate}|${value.toDate}`
  const fromInput = draftRange && draftRange.baseKey === valueKey ? draftRange.from : formatInputDate(value.fromDate)
  const toInput = draftRange && draftRange.baseKey === valueKey ? draftRange.to : formatInputDate(value.toDate)

  const calendarRange = useMemo<DateRange>(
    () => ({ from: fromIsoDate(value.fromDate), to: fromIsoDate(value.toDate) }),
    [value.fromDate, value.toDate],
  )

  const preset = useMemo<DateRangePreset>(() => {
    const matchedPreset = activePresets.find((item) => {
      if (item.id === 'custom' || (item.id === 'today' && !showToday)) return false
      return isSameRange(getPresetRange(item.id), value)
    })
    return matchedPreset?.id || 'custom'
  }, [activePresets, value, showToday])

  const rangeLabel = useMemo(() => {
    const from = calendarRange.from
    const to = calendarRange.to
    if (!from && !to) return 'From Date - To Date'
    if (from && to) {
      if (isSameDay(from, to)) return format(from, 'dd MMM yyyy')
      return `${format(from, 'dd MMM yyyy')} - ${format(to, 'dd MMM yyyy')}`
    }
    if (from) return `${format(from, 'dd MMM yyyy')} - ...`
    return `... - ${to ? format(to, 'dd MMM yyyy') : ''}`
  }, [calendarRange.from, calendarRange.to])

  const applyPreset = (nextPreset: DateRangePreset) => {
    if (nextPreset === 'custom') return
    const nextRange = getPresetRange(nextPreset)
    setDraftRange(null)
    setInputError('')
    const nextMonth = fromIsoDate(nextRange.fromDate)
    if (nextMonth) setCalendarMonth(nextMonth)
    onChange(nextRange)
  }

  const clearRange = () => {
    setDraftRange(null)
    setInputError('')
    onChange({ fromDate: '', toDate: '' })
  }

  const handleCalendarChange = (range: DateRange | undefined) => {
    setDraftRange(null)
    setInputError('')
    onChange({
      fromDate: range?.from ? toIsoDate(range.from) : '',
      toDate: range?.to ? toIsoDate(range.to) : '',
    })
  }

  const handleTypedDateChange = (side: 'from' | 'to', rawText: string) => {
    const previousText = side === 'from' ? fromInput : toInput
    const formattedText = formatMaskedDateInput(rawText, previousText)
    if (formattedText === null) return

    const nextFromText = side === 'from' ? formattedText : fromInput
    const nextToText = side === 'to' ? formattedText : toInput

    const parsed = parseTypedDate(formattedText)
    if (parsed === null) {
      setDraftRange({ baseKey: valueKey, from: nextFromText, to: nextToText })
      setInputError('')
      return
    }

    if (parsed && futureOnly && parsed < todayIso) {
      setDraftRange({ baseKey: valueKey, from: nextFromText, to: nextToText })
      setInputError('Date must be today or in the future.')
      return
    }

    if (parsed && !futureOnly && effectiveMaxDate && parsed > effectiveMaxDate) {
      setDraftRange({ baseKey: valueKey, from: nextFromText, to: nextToText })
      setInputError(`Date cannot be after ${formatInputDate(effectiveMaxDate)}.`)
      return
    }

    const nextFromIso = side === 'from' ? parsed : value.fromDate
    const nextToIso = side === 'to' ? parsed : value.toDate
    if (nextFromIso && nextToIso && nextFromIso > nextToIso) {
      setDraftRange({ baseKey: valueKey, from: nextFromText, to: nextToText })
      setInputError('From date cannot be after To date.')
      return
    }

    setInputError('')
    const nextKey = `${nextFromIso}|${nextToIso}`
    setDraftRange({ baseKey: nextKey, from: nextFromText, to: nextToText })
    if (parsed) {
      const nextMonth = fromIsoDate(parsed)
      if (nextMonth) setCalendarMonth(nextMonth)
    }
    onChange({ fromDate: nextFromIso, toDate: nextToIso })
  }

  const handleTypedBlur = () => {
    const fromParsed = parseTypedDate(fromInput)
    const toParsed = parseTypedDate(toInput)
    if (fromParsed === null || toParsed === null) {
      setInputError('Use MM/DD/YYYY format (e.g. 10/21/2026).')
      return
    }
    if (!inputError) {
      setDraftRange(null)
    }
  }

  const handleTypedKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !inputError && parseTypedDate(fromInput) !== null && parseTypedDate(toInput) !== null) {
      setDraftRange(null)
      setIsOpen(false)
      onDone?.(value)
    }
  }

  return (
    <div className={cn('flex flex-wrap items-end gap-2', className)}>
      <div className="min-w-[300px]">
        {showLabels ? <p className="mb-1 text-xs text-muted-foreground">Date Range</p> : null}
        <Popover
          open={isOpen}
          onOpenChange={(open) => {
            setIsOpen(open)
            if (open) {
              setDraftRange(null)
              setInputError('')
              setCalendarMonth(fromIsoDate(value.fromDate) || (futureOnly ? todayValue : maxDateValue) || new Date())
            }
          }}
          modal={modal}
        >
          <PopoverAnchor asChild>
            <div
              className={cn(
                'flex h-10 w-full items-center gap-1.5 rounded-md border border-sky-300/70 bg-white/80 px-2.5 text-sm shadow-sm focus-within:ring-2 focus-within:ring-blue-300 focus-within:ring-offset-1',
                inputClassName,
              )}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Open date range calendar"
                  className="flex shrink-0 items-center text-sky-600 hover:text-sky-700 focus:outline-none"
                >
                  <CalendarDays className="h-4 w-4" />
                </button>
              </PopoverTrigger>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={fromInput}
                onChange={(event) => handleTypedDateChange('from', event.target.value)}
                onBlur={handleTypedBlur}
                onKeyDown={handleTypedKeyDown}
                placeholder="MM/DD/YYYY"
                aria-label="From date"
                className="w-[86px] bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <span className="shrink-0 text-xs text-muted-foreground">–</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={toInput}
                onChange={(event) => handleTypedDateChange('to', event.target.value)}
                onBlur={handleTypedBlur}
                onKeyDown={handleTypedKeyDown}
                placeholder="MM/DD/YYYY"
                aria-label="To date"
                className="w-[86px] bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <div className="ml-auto flex shrink-0 items-center gap-1">
                {(value.fromDate || value.toDate || fromInput || toInput) ? (
                  <button
                    type="button"
                    onClick={clearRange}
                    aria-label="Clear date range"
                    className="rounded p-0.5 text-muted-foreground hover:bg-slate-100 hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="Toggle date range picker"
                    className="rounded p-0.5 text-muted-foreground hover:bg-slate-100 hover:text-foreground focus:outline-none"
                  >
                    <ChevronDown className="h-4 w-4 opacity-70" />
                  </button>
                </PopoverTrigger>
              </div>
            </div>
          </PopoverAnchor>
          {inputError ? <p className="mt-1 text-xs text-red-600">{inputError}</p> : null}
          <PopoverContent
            className={cn('pointer-events-auto w-[760px] max-w-[96vw] p-0', selectClassName)}
            style={{ pointerEvents: 'auto' }}
            align="start"
            onOpenAutoFocus={(event) => event.preventDefault()}
            onPointerDown={(event) => event.stopPropagation()}
            onFocusCapture={(event) => event.stopPropagation()}
          >
            <div className="flex flex-col md:flex-row">
              <div className="w-full border-b bg-zinc-50/70 p-3 md:w-[180px] md:border-b-0 md:border-r">
                <div className="mb-2 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  <Funnel className="h-3 w-3" />
                  {futureOnly ? 'Upcoming Ranges' : 'Quick Ranges'}
                </div>
                <div className="space-y-1">
                  {activePresets.filter((item) => item.id !== 'custom' && (item.id !== 'today' || showToday)).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => applyPreset(item.id)}
                      className={cn(
                        'w-full rounded-md px-2.5 py-2 text-left text-sm transition-colors',
                        preset === item.id
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-foreground hover:bg-blue-50',
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 p-2">
                <div className="mb-2 grid grid-cols-1 gap-2 border-b px-2 pb-3 pt-1 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-muted-foreground">From date</label>
                    <Input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      value={fromInput}
                      onChange={(event) => handleTypedDateChange('from', event.target.value)}
                      onBlur={handleTypedBlur}
                      onKeyDown={handleTypedKeyDown}
                      placeholder="MM/DD/YYYY"
                      aria-label="From date (calendar)"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-muted-foreground">To date</label>
                    <Input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      value={toInput}
                      onChange={(event) => handleTypedDateChange('to', event.target.value)}
                      onBlur={handleTypedBlur}
                      onKeyDown={handleTypedKeyDown}
                      placeholder="MM/DD/YYYY"
                      aria-label="To date (calendar)"
                      className="h-8 text-xs"
                    />
                  </div>
                  {inputError ? (
                    <p className="text-xs text-red-600 sm:col-span-2">{inputError}</p>
                  ) : null}
                </div>

                <Calendar
                  mode="range"
                  numberOfMonths={2}
                  selected={calendarRange}
                  onSelect={handleCalendarChange}
                  month={calendarMonth}
                  onMonthChange={setCalendarMonth}
                  disabled={futureOnly ? (todayValue ? { before: todayValue } : undefined) : (maxDateValue ? { after: maxDateValue } : undefined)}
                />

                <div className="flex items-center justify-between border-t px-4 py-3">
                  <p className="text-xs text-muted-foreground">Selected: {rangeLabel}</p>
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={clearRange}>
                      <X className="mr-1 h-3.5 w-3.5" />
                      Clear
                    </Button>
                    <Button type="button" size="sm" onClick={() => {
                        setIsOpen(false)
                        onDone?.(value)
                      }}
                    >
                      Done
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  )
}