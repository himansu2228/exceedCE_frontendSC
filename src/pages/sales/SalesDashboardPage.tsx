import { useEffect, useMemo, useState } from 'react'
import type { ComponentType } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AlertTriangle, CalendarDays, DollarSign, ShoppingCart, Activity, Percent, Download, UsersRound } from 'lucide-react'
import * as XLSX from 'xlsx-js-style'
import { getSalesDashboard, getSalesCustomerCohort, getSalesAttributionBySource } from '@/lib/api'
import type { SalesDashboardResponse, CustomerCohortAnalysis, SalesAttributionBySource } from '@/lib/api'
import { DateRangeFilter, type DateRangeValue } from '@/components/filters/DateRangeFilter'
import { formatCurrency } from './shared'
import { OrderStatusDetailsDialog, type OrderStatusSelection } from './OrderStatusDetailsDialog'

// State code to full name mapping
const STATE_NAMES: Record<string, string> = {
  'NC': 'North Carolina',
  'SC': 'South Carolina',
  'HI': 'Hawaii',
  'MI': 'Michigan',
  'MO': 'Missouri',
  'IL': 'Illinois',
  'AL': 'Alabama',
  'ID': 'Idaho',
  'NV': 'Nevada',
  'CA': 'California',
  'WA': 'Washington',
}

function wrapLabel(label: string, maxChars: number, maxLines: number): string[] {
  const words = label.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (next.length <= maxChars || !current) {
      current = next
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    const last = kept[maxLines - 1]
    kept[maxLines - 1] = last.length > maxChars - 3 ? `${last.slice(0, maxChars - 3)}...` : `${last}...`
    return kept
  }
  return lines
}

interface CourseTickProps {
  x?: number
  y?: number
  payload?: { value: string }
}

function CourseAxisTick({ x = 0, y = 0, payload }: CourseTickProps) {
  const lines = wrapLabel(String(payload?.value || ''), 26, 3)
  const lineHeight = 12
  const startDy = -((lines.length - 1) * lineHeight) / 2
  return (
    <g transform={`translate(${x},${y})`}>
      <title>{payload?.value}</title>
      <text x={-8} textAnchor="end" fill="#334155" fontSize={11}>
        {lines.map((line, i) => (
          <tspan key={i} x={-8} dy={i === 0 ? startDy + 4 : lineHeight}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  )
}

function truncateSourceLabel(label: string, maxLength = 24) {
  if (!label) return ''
  return label.length > maxLength ? `${label.slice(0, maxLength - 3)}...` : label
}

function formatCompactCurrency(value: number) {
  return new Intl.NumberFormat(undefined, {
    notation: 'compact',
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 1,
  }).format(value)
}

const SOURCE_COLORS = ['#2563eb', '#7c3aed', '#db2777', '#d97706', '#059669', '#0891b2', '#4f46e5', '#be123c']
const METRIC_ACCENTS = ['#2563eb', '#0f766e', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#16a34a']

function formatHeaderDate(isoDate: string): string {
  if (!isoDate) return ''
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return isoDate
  return date.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

// Custom tooltip for Revenue by State chart
interface StateTooltipProps {
  active?: boolean
  payload?: Array<{ value: number; payload: { state: string; revenue: number } }>
  label?: string
}

interface CourseTooltipProps {
  active?: boolean
  payload?: Array<{ value: number; payload: { course: string; revenue: number } }>
}

interface OrderStatusDatum {
  name: string
  apiStatus: string
  value: number
  color: string
  description: string
}

interface OrderStatusTooltipProps {
  active?: boolean
  payload?: Array<{ value: number; payload: OrderStatusDatum }>
  total: number
}

function CustomStateTooltip({ active, payload }: StateTooltipProps) {
  if (!active || !payload || payload.length === 0) return null
  
  const data = payload[0]?.payload
  if (!data) return null
  
  const fullName = STATE_NAMES[data.state] || data.state
  
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
      <p className="font-semibold text-slate-900">{fullName} ({data.state})</p>
      <p className="text-sm text-slate-600">Revenue: {formatCurrency(data.revenue)}</p>
    </div>
  )
}

function CustomCourseTooltip({ active, payload }: CourseTooltipProps) {
  if (!active || !payload || payload.length === 0) return null

  const data = payload[0]?.payload
  if (!data) return null

  return (
    <div className="max-w-[28rem] rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
      <p
        className="overflow-hidden break-words font-semibold leading-snug text-slate-900 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2]"
        title={data.course}
      >
        {data.course}
      </p>
      <p className="text-sm text-slate-600">Revenue: {formatCurrency(data.revenue)}</p>
    </div>
  )
}

function CustomOrderStatusTooltip({ active, payload, total }: OrderStatusTooltipProps) {
  if (!active || !payload || payload.length === 0) return null

  const data = payload[0]?.payload
  if (!data) return null

  const share = total > 0 ? (data.value / total) * 100 : 0

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
      <p className="font-semibold text-slate-900">{data.name}</p>
      <p className="text-sm text-slate-600">{data.description}</p>
      <p className="mt-1 text-sm text-slate-700">
        {data.value.toLocaleString()} orders ({share.toFixed(1)}%)
      </p>
    </div>
  )
}

export function SalesDashboardPage() {
  const [dateRange, setDateRange] = useState<DateRangeValue>({ fromDate: '', toDate: '' })
  const [data, setData] = useState<SalesDashboardResponse | null>(null)
  const [cohortData, setCohortData] = useState<CustomerCohortAnalysis | null>(null)
  const [attributionData, setAttributionData] = useState<SalesAttributionBySource | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [appliedRange, setAppliedRange] = useState<DateRangeValue>({ fromDate: '', toDate: '' })
  const [selectedStatus, setSelectedStatus] = useState<OrderStatusSelection | null>(null)

  const selectedRangeLabel = useMemo(() => {
    if (!dateRange.fromDate && !dateRange.toDate) return ''
    const from = dateRange.fromDate ? formatHeaderDate(dateRange.fromDate) : '...'
    const to = dateRange.toDate ? formatHeaderDate(dateRange.toDate) : '...'
    return `Showing data for ${from} - ${to}`
  }, [dateRange.fromDate, dateRange.toDate])

  const cohortPeriodLabel =
    appliedRange.fromDate && appliedRange.toDate
      ? appliedRange.fromDate === appliedRange.toDate
        ? formatHeaderDate(appliedRange.fromDate)
        : `${formatHeaderDate(appliedRange.fromDate)} - ${formatHeaderDate(appliedRange.toDate)}`
      : 'All available history'

  const load = async (range: DateRangeValue = dateRange) => {
    try {
      setLoading(true)
      setError(null)
      const [dashboardResponse, cohortResponse, attributionResponse] = await Promise.all([
        getSalesDashboard({
          fromDate: range.fromDate || undefined,
          toDate: range.toDate || undefined,
        }),
        getSalesCustomerCohort({
          fromDate: range.fromDate || undefined,
          toDate: range.toDate || undefined,
        }),
        getSalesAttributionBySource({
          fromDate: range.fromDate || undefined,
          toDate: range.toDate || undefined,
        }),
      ])
      setData(dashboardResponse)
      setAppliedRange(range)
      setCohortData(cohortResponse)
      setAttributionData(attributionResponse)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const stateChart = useMemo(() => {
    if (!data) return []
    return data.revenueByState.slice(0, 10)
  }, [data])

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-80 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 text-red-700">
        <AlertTriangle className="h-5 w-5" />
        <span>{error || 'Unable to load sales dashboard'}</span>
      </div>
    )
  }

  const kpi = data.kpi
  const orderStatusData: OrderStatusDatum[] = [
    {
      name: 'Completed',
      apiStatus: 'COMPLETED',
      value: kpi.completedOrders,
      color: '#16a34a',
      description: 'Successfully processed orders',
    },
    {
      name: 'Pending',
      apiStatus: 'PENDING_PAYMENT',
      value: kpi.pendingOrders,
      color: '#f59e0b',
      description: 'Awaiting confirmation or action',
    },
    {
      name: 'Refunded',
      apiStatus: 'REFUNDED',
      value: kpi.refundedOrders,
      color: '#0ea5e9',
      description: 'Orders reversed and refunded',
    },
    {
      name: 'Failed',
      apiStatus: 'FAILED',
      value: kpi.failedPayments,
      color: '#ef4444',
      description: 'Payment attempt was not captured',
    },
  ]
  const totalOrderStatuses = orderStatusData.reduce((sum, item) => sum + item.value, 0)
  const attributionSources = attributionData?.sources ?? []
  const attributionChartData = attributionSources.map((source, idx) => ({
    ...source,
    color: SOURCE_COLORS[idx % SOURCE_COLORS.length],
  }))
  const attributionChartHeight = Math.max(480, attributionChartData.length * 42)

  const exportAttributionSources = () => {
    if (attributionSources.length === 0) return

    const worksheet = XLSX.utils.json_to_sheet(
      attributionSources.map((source) => ({
        Source: source.source,
        Customers: source.customerCount,
        Orders: source.orderCount,
        Revenue: source.revenue,
        'Revenue Share (%)': source.percentOfRevenue,
      }))
    )
    worksheet['!cols'] = [
      { wch: 32 },
      { wch: 14 },
      { wch: 12 },
      { wch: 16 },
      { wch: 20 },
    ]

    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Sales Attribution')
    const rangeSuffix =
      appliedRange.fromDate && appliedRange.toDate
        ? `${appliedRange.fromDate}-to-${appliedRange.toDate}`
        : 'all-history'
    XLSX.writeFile(workbook, `sales-attribution-${rangeSuffix}.xlsx`)
  }

  return (
    <div className="space-y-6 pb-8 animate-fadeIn">
      <div className="overflow-hidden rounded-2xl border border-white/70 bg-white/85 p-5 shadow-[0_24px_70px_-42px_rgba(15,23,42,0.7)] backdrop-blur">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase text-blue-700">Executive Sales Command</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-950">Sales Dashboard</h1>
            <p className="mt-1 text-sm text-muted-foreground">Live KPIs, attribution quality, cohorts, and revenue movement in one control view.</p>
          {selectedRangeLabel ? (
            <p className="mt-1 break-words text-xs font-medium text-blue-700">{selectedRangeLabel}</p>
          ) : null}
          </div>
        <div className="flex w-full flex-col gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2 sm:w-auto sm:flex-row sm:items-end">
          <DateRangeFilter
            value={dateRange}
            onChange={setDateRange}
            onDone={(range) => void load(range)}
            showLabels={false}
            showToday
            className="w-full sm:w-auto [&>div]:min-w-0 sm:[&>div]:min-w-[300px]"
          />
        </div>
      </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-blue-200/70 bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-6 text-white shadow-[0_30px_80px_-42px_rgba(30,64,175,0.85)]">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium text-blue-600">Year-to-Date Sales</p>
            <p className="mt-2 break-words text-4xl font-semibold tracking-tight text-white">{formatCurrency(kpi.yearlySales)}</p>
            <p className="mt-3 break-words text-sm text-blue-100/90">
              {kpi.orders.toLocaleString()} orders • {formatCurrency(kpi.averageOrderValue)} average value
            </p>
          </div>
          <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-2 lg:min-w-[24rem]">
            <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur">
              <p className="text-xs font-medium uppercase text-blue-100/80">Monthly Avg</p>
              <p className="mt-1 text-xl font-semibold text-white">
                {formatCurrency(kpi.yearlySales / 12)}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200/30 bg-amber-300/10 px-4 py-3 backdrop-blur">
              <p className="text-xs font-medium uppercase text-amber-100/90">Growth</p>
              <p className="mt-1 text-xl font-semibold text-white">{kpi.salesGrowthPercent.toFixed(2)}%</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric title="Total Sales" value={formatCurrency(kpi.totalSales)} icon={DollarSign} accent={METRIC_ACCENTS[0]} />
        <Metric title="Orders" value={kpi.orders.toLocaleString()} icon={ShoppingCart} accent={METRIC_ACCENTS[1]} />
        <Metric title="Avg Order Value" value={formatCurrency(kpi.averageOrderValue)} icon={Activity} accent={METRIC_ACCENTS[2]} />
        <Metric title="Sales Growth" value={`${kpi.salesGrowthPercent.toFixed(2)}%`} icon={Percent} accent={METRIC_ACCENTS[3]} />
        <Metric title="Today" value={formatCurrency(kpi.todaySales)} accent={METRIC_ACCENTS[4]} />
        <Metric title="Weekly" value={formatCurrency(kpi.weeklySales)} accent={METRIC_ACCENTS[5]} />
        <Metric title="Monthly" value={formatCurrency(kpi.monthlySales)} accent={METRIC_ACCENTS[6]} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
  <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle>Monthly Revenue vs Orders</CardTitle>
            <p className="text-sm text-muted-foreground">Revenue and order volume across the selected period.</p>
          </CardHeader>
          <CardContent>
            <div className="h-64 rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50/80 to-white p-3 sm:h-80">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.revenueByMonth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#dbeafe" />
                  <XAxis dataKey="month" />
                  <YAxis yAxisId="revenue" tickFormatter={(value) => formatCompactCurrency(Number(value || 0))} />
                  <YAxis yAxisId="orders" orientation="right" />
                  <Tooltip formatter={(value, name) => (name === 'Revenue' ? formatCurrency(Number(value || 0)) : Number(value || 0).toLocaleString())} />
                  <Legend />
                  <Line yAxisId="revenue" type="monotone" dataKey="revenue" name="Revenue" stroke="#2563eb" strokeWidth={2} dot={false} />
                  <Line yAxisId="orders" type="monotone" dataKey="orders" name="Orders" stroke="#0f766e" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

  <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle>Top Revenue States</CardTitle>
            <p className="text-sm text-muted-foreground">Top state contribution by collected revenue.</p>
          </CardHeader>
          <CardContent>
            <div className="h-64 rounded-xl border border-cyan-100 bg-gradient-to-br from-cyan-50/70 to-white p-3 sm:h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stateChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#cffafe" />
                  <XAxis dataKey="state" />
                  <YAxis />
                  <Tooltip content={<CustomStateTooltip />} />
                  <Bar dataKey="revenue" fill="#0284c7" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle>Revenue by Product (Top 10)</CardTitle>
            <p className="text-sm text-muted-foreground">Highest-grossing products, including packages.</p>
          </CardHeader>
          <CardContent>
            <div className="h-[22rem] rounded-xl border border-teal-100 bg-gradient-to-br from-teal-50/70 to-white p-3 sm:h-[26rem]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.revenueByProduct ?? data.revenueByCourse} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 4 }} barCategoryGap="18%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#ccfbf1" />
                  <XAxis type="number" />
                  <YAxis
                    dataKey="course"
                    type="category"
                    width={190}
                    interval={0}
                    tick={<CourseAxisTick />}
                  />
                  <Tooltip content={<CustomCourseTooltip />} />
                  <Bar dataKey="revenue" fill="#0f766e" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle>Revenue by Course (Top 10)</CardTitle>
            <p className="text-sm text-muted-foreground">Highest-grossing individual courses (excludes packages).</p>
          </CardHeader>
          <CardContent>
            <div className="h-[22rem] rounded-xl border border-emerald-100 bg-gradient-to-br from-emerald-50/70 to-white p-3 sm:h-[26rem]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.revenueByIndividualCourse ?? []} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 4 }} barCategoryGap="18%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#d1fae5" />
                  <XAxis type="number" />
                  <YAxis
                    dataKey="course"
                    type="category"
                    width={190}
                    interval={0}
                    tick={<CourseAxisTick />}
                  />
                  <Tooltip content={<CustomCourseTooltip />} />
                  <Bar dataKey="revenue" fill="#059669" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden lg:col-span-2">
          <CardHeader>
            <CardTitle>Order Status Mix</CardTitle>
            <p className="text-sm text-muted-foreground">
              Distribution of all sales orders by current lifecycle state.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
              <div className="relative h-72 rounded-xl border border-emerald-100 bg-gradient-to-br from-emerald-50/70 to-white p-2">
                <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
                  <div className="rounded-full border border-slate-200 bg-white px-5 py-3 text-center shadow-sm">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Total Orders</p>
                    <p className="text-2xl font-semibold text-slate-900">{totalOrderStatuses.toLocaleString()}</p>
                  </div>
                </div>
                <div className="relative z-10 h-full w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={orderStatusData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={72}
                        outerRadius={102}
                        paddingAngle={3}
                        stroke="#ffffff"
                        strokeWidth={2}
                        className="cursor-pointer"
                        onClick={(_, index) => {
                          const status = orderStatusData[index]
                          if (status) setSelectedStatus({ name: status.name, apiStatus: status.apiStatus })
                        }}
                      >
                        {orderStatusData.map((status) => (
                          <Cell key={status.name} fill={status.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<CustomOrderStatusTooltip total={totalOrderStatuses} />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="space-y-2">
                {orderStatusData.map((status) => {
                  const share = totalOrderStatuses > 0 ? (status.value / totalOrderStatuses) * 100 : 0

                  return (
                    <button
                      type="button"
                      key={status.name}
                      onClick={() => setSelectedStatus({ name: status.name, apiStatus: status.apiStatus })}
                      className="block w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2.5 text-left shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: status.color }} />
                            {status.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600">{status.description}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-semibold text-slate-900">{status.value.toLocaleString()}</p>
                          <p className="text-xs text-slate-600">{share.toFixed(1)}%</p>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              Higher completed share indicates stronger checkout health, while pending and failed shares help identify recovery opportunities.
            </div>
            <OrderStatusDetailsDialog
              selection={selectedStatus}
              fromDate={appliedRange.fromDate || undefined}
              toDate={appliedRange.toDate || undefined}
              onClose={() => setSelectedStatus(null)}
            />
          </CardContent>
        </Card>

        <Card className="relative overflow-hidden lg:col-span-2">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-blue-500 via-indigo-500 to-violet-500" />
          <CardHeader className="pb-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100">
                  <UsersRound className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle>Customer Cohorts</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Unique customers with at least one order in the selected period.
                  </p>
                </div>
              </div>
              <div className="inline-flex items-center gap-2 self-start rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 sm:self-auto">
                <CalendarDays className="h-3.5 w-3.5 text-indigo-600" />
                {cohortPeriodLabel}
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="relative overflow-hidden rounded-2xl border border-indigo-100 bg-gradient-to-br from-slate-50 via-indigo-50/70 to-white px-5 py-6 sm:px-7">
              <div className="pointer-events-none absolute -right-8 -top-16 h-48 w-48 rounded-full bg-indigo-200/25 blur-2xl" />
              <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-700">
                    Unique customers
                  </p>
                  <p className="mt-2 text-sm text-slate-600">
                    Each customer is counted once, regardless of order count.
                  </p>
                </div>
                <div className="flex items-center gap-3 self-start rounded-xl border border-white/80 bg-white/80 px-4 py-2 shadow-sm sm:self-auto">
                  <UsersRound className="h-5 w-5 text-indigo-600" />
                  <p className="text-4xl font-semibold tracking-tight text-slate-950">
                    {cohortData ? cohortData.totalCustomers.toLocaleString() : '-'}
                  </p>
                  <span className="pt-3 text-xs font-medium text-slate-500">customers</span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden lg:col-span-2">
          <CardHeader>
            <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle>Sales Attribution by Source</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Revenue breakdown by marketing channel or sales source.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  <span className="font-semibold text-slate-900">{attributionSources.length}</span> sources tracked
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={attributionSources.length === 0}
                  onClick={exportAttributionSources}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Export Excel
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {attributionSources.length > 0 ? (
              <div className="space-y-4">
                <div className="max-h-[36rem] overflow-y-auto rounded-xl border border-blue-100 bg-gradient-to-br from-slate-50 via-blue-50/60 to-white p-3" aria-label="Revenue by sales source chart">
                  <div style={{ height: `${attributionChartHeight}px` }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={attributionChartData}
                        layout="vertical"
                        margin={{ top: 8, right: 24, bottom: 8, left: 24 }}
                        barCategoryGap="20%"
                      >
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#dbeafe" />
                        <XAxis type="number" tickFormatter={(value) => formatCompactCurrency(Number(value || 0))} />
                        <YAxis
                          dataKey="source"
                          type="category"
                          width={190}
                          interval={0}
                          tickMargin={10}
                          tickFormatter={(value) => truncateSourceLabel(String(value || ''))}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#ffffff',
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px',
                            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
                          }}
                          formatter={(value) => formatCurrency(Number(value ?? 0))}
                          labelFormatter={(label) => String(label)}
                        />
                        <Bar dataKey="revenue" radius={[0, 6, 6, 0]}>
                          {attributionChartData.map((source) => (
                            <Cell key={source.source} fill={source.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {attributionSources.map((source, idx) => (
                    <div key={source.source} className="rounded-lg border border-slate-200 bg-white/90 px-3 py-2 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 break-words text-sm font-semibold leading-snug text-slate-900">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded"
                              style={{
                                backgroundColor: SOURCE_COLORS[idx % SOURCE_COLORS.length],
                              }}
                            />
                            {source.source}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {source.customerCount} customers • {source.orderCount} orders
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-semibold text-slate-900">
                            {formatCurrency(source.revenue)}
                          </p>
                          <p className="text-xs text-slate-600">{source.percentOfRevenue.toFixed(1)}%</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg border border-orange-100 bg-orange-50 px-3 py-2 text-xs text-orange-800">
                  Top attribution channel: <strong>{attributionSources[0]?.source}</strong> with{' '}
                  {formatCurrency(attributionSources[0]?.revenue || 0)} ({attributionSources[0]?.percentOfRevenue.toFixed(1)}% of total)
                </div>
              </div>
            ) : (
              <div className="flex h-80 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50">
                <p className="text-sm text-slate-600">No attribution data available</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function Metric({
  title,
  value,
  icon: Icon,
  accent = '#2563eb',
}: {
  title: string
  value: string
  icon?: ComponentType<{ className?: string }>
  accent?: string
}) {
  return (
    <Card className="group overflow-hidden">
      <div className="h-1" style={{ backgroundColor: accent }} />
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-xs uppercase text-muted-foreground">
          <span>{title}</span>
          {Icon ? (
            <span className="rounded-lg p-2 text-white shadow-sm transition-transform group-hover:scale-105" style={{ backgroundColor: accent }}>
              <Icon className="h-4 w-4" />
            </span>
          ) : null}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold text-slate-950">{value}</p>
      </CardContent>
    </Card>
  )
}
