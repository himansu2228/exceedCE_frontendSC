import { format, parse, parseISO } from 'date-fns'
import type { CbaFunnelCompletion } from '@/lib/api'
import type { DateRangeValue } from '@/components/filters/DateRangeFilter'

export interface CompletionRangeSummary {
  completions: number
  students: number
  byCourse: Map<string, number>
  rows: CbaFunnelCompletion[]
}

/**
 * Normalizes LMS completion date values (`YYYY-MM-DD` or `DD-Mon-YYYY`) to `yyyy-MM-dd`.
 */
export function toCompletionDateKey(value: string | null | undefined): string | null {
  if (!value) return null
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(value)
  if (iso) return iso[1]
  const dmy = parse(value, 'dd-MMM-yyyy', new Date())
  if (!Number.isNaN(dmy.getTime())) return format(dmy, 'yyyy-MM-dd')
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : format(parsed, 'yyyy-MM-dd')
}

export function formatCompletionDate(value: string | null | undefined): string {
  if (!value) return '-'
  const key = toCompletionDateKey(value)
  if (!key) return value
  return format(parseISO(key), 'MMM dd, yyyy')
}

export function formatCompletionRangeLabel(range: DateRangeValue): string {
  if (!range.fromDate || !range.toDate) return 'Not selected'
  return `${format(parseISO(range.fromDate), 'MMM d, yyyy')} - ${format(parseISO(range.toDate), 'MMM d, yyyy')}`
}

export function summarizeCompletionsByRange(
  records: CbaFunnelCompletion[],
  range: DateRangeValue,
): CompletionRangeSummary | null {
  if (!range.fromDate || !range.toDate) return null
  const inRange = records.filter((record) => {
    const key = toCompletionDateKey(record.date_completed)
    return key !== null && key >= range.fromDate && key <= range.toDate
  })
  const byCourse = new Map<string, number>()
  for (const record of inRange) {
    byCourse.set(record.course, (byCourse.get(record.course) || 0) + 1)
  }
  return {
    completions: inRange.length,
    students: new Set(inRange.map((record) => record.user_id)).size,
    byCourse,
    rows: inRange,
  }
}

export function formatCompletionChange(current: number, previous: number): { delta: string; percent: string } {
  const delta = current - previous
  const sign = delta > 0 ? '+' : ''
  return {
    delta: `${sign}${delta.toLocaleString()}`,
    percent: previous > 0 ? `${sign}${((delta / previous) * 100).toFixed(1)}%` : '-',
  }
}

