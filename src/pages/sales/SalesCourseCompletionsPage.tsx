import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { CalendarCheck2, CheckSquare, Download, RefreshCw, Search, Square } from 'lucide-react'
import { format, parseISO, subYears } from 'date-fns'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { PaginationControls } from '@/components/ui/pagination-controls'

import {
  getCourseCompletionCatalog,
  getCourseCompletionsFunnel,
  type CourseCompletionCatalogItem,
  type CourseCompletionsFunnel,
} from '@/lib/api'
import { DateRangeFilter, type DateRangeValue } from '@/components/filters/DateRangeFilter'
import {
  formatCompletionChange,
  formatCompletionDate,
  formatCompletionRangeLabel,
  summarizeCompletionsByRange,
} from '@/lib/courseCompletions'

type FunnelStage = 'enrolled' | 'started' | 'completed'

export function SalesCourseCompletionsPage() {
  const [catalog, setCatalog] = useState<CourseCompletionCatalogItem[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [courseSearch, setCourseSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<number[]>([])

  const [funnel, setFunnel] = useState<CourseCompletionsFunnel | null>(null)
  const [funnelLoading, setFunnelLoading] = useState(false)
  const [funnelError, setFunnelError] = useState<string | null>(null)
  const [stage, setStage] = useState<FunnelStage>('enrolled')
  const [studentSearch, setStudentSearch] = useState('')
  const [studentPage, setStudentPage] = useState(1)
  const [studentPageSize, setStudentPageSize] = useState(100)

  const [dateRange, setDateRange] = useState<DateRangeValue>({ fromDate: '', toDate: '' })
  const [comparisonRangeOne, setComparisonRangeOne] = useState<DateRangeValue>({ fromDate: '', toDate: '' })
  const [comparisonRangeTwo, setComparisonRangeTwo] = useState<DateRangeValue>({ fromDate: '', toDate: '' })
  const [comparisonDialogOpen, setComparisonDialogOpen] = useState(false)

  const loadCatalog = useCallback(async (refresh = false) => {
    setCatalogLoading(true)
    setCatalogError(null)
    try {
      const response = await getCourseCompletionCatalog(refresh)
      setCatalog(response.courses ?? [])
    } catch (loadError) {
      setCatalogError(loadError instanceof Error ? loadError.message : 'Unable to load ExceedCE course catalog')
    } finally {
      setCatalogLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getCourseCompletionCatalog(false)
      .then((response) => {
        if (!cancelled) setCatalog(response.courses ?? [])
      })
      .catch((loadError) => {
        if (!cancelled) {
          setCatalogError(loadError instanceof Error ? loadError.message : 'Unable to load ExceedCE course catalog')
        }
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const filteredCatalog = useMemo(() => {
    const query = courseSearch.trim().toLowerCase()
    if (!query) return catalog
    return catalog.filter((course) => (
      course.name.toLowerCase().includes(query) || String(course.id).includes(query)
    ))
  }, [catalog, courseSearch])

  const toggleCourse = (courseId: number) => {
    setSelectedIds((prev) => (
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    ))
  }

  const selectVisibleCourses = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const course of filteredCatalog) next.add(course.id)
      return Array.from(next)
    })
  }

  const clearVisibleCourses = () => {
    const visibleSet = new Set(filteredCatalog.map((course) => course.id))
    setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)))
  }

  const selectAllCatalog = () => {
    setSelectedIds(catalog.map((course) => course.id))
  }

  const clearSelection = () => {
    setSelectedIds([])
  }

  const loadFunnel = async (refresh = false) => {
    if (selectedIds.length === 0) {
      setFunnelError('Select at least one course to load completions.')
      return
    }

    setFunnelLoading(true)
    setFunnelError(null)
    try {
      const useAllFlag = catalog.length > 0 && selectedIds.length === catalog.length
      const response = await getCourseCompletionsFunnel(useAllFlag ? 'all' : selectedIds, refresh)
      setFunnel(response)
      setStudentPage(1)
    } catch (loadError) {
      setFunnelError(loadError instanceof Error ? loadError.message : 'Unable to load course completion funnel')
    } finally {
      setFunnelLoading(false)
    }
  }

  const completionRecords = useMemo(() => funnel?.completions ?? [], [funnel])

  const currentSummary = useMemo(
    () => summarizeCompletionsByRange(completionRecords, dateRange),
    [completionRecords, dateRange],
  )
  const comparisonSummaryOne = useMemo(
    () => summarizeCompletionsByRange(completionRecords, comparisonRangeOne),
    [completionRecords, comparisonRangeOne],
  )
  const comparisonSummaryTwo = useMemo(
    () => summarizeCompletionsByRange(completionRecords, comparisonRangeTwo),
    [completionRecords, comparisonRangeTwo],
  )

  const courseComparison = useMemo(() => {
    if (!comparisonSummaryOne || !comparisonSummaryTwo) return []
    const courseNames = new Set([
      ...(funnel?.selectedCourses.map((course) => course.name) ?? []),
      ...comparisonSummaryOne.byCourse.keys(),
      ...comparisonSummaryTwo.byCourse.keys(),
    ])
    return Array.from(courseNames)
      .map((course) => ({
        course,
        current: comparisonSummaryOne.byCourse.get(course) || 0,
        previous: comparisonSummaryTwo.byCourse.get(course) || 0,
      }))
      .sort((a, b) => b.current + b.previous - (a.current + a.previous) || a.course.localeCompare(b.course))
  }, [funnel, comparisonSummaryOne, comparisonSummaryTwo])

  const setComparisonPreviousYear = () => {
    if (!comparisonRangeOne.fromDate || !comparisonRangeOne.toDate) return
    setComparisonRangeTwo({
      fromDate: format(subYears(parseISO(comparisonRangeOne.fromDate), 1), 'yyyy-MM-dd'),
      toDate: format(subYears(parseISO(comparisonRangeOne.toDate), 1), 'yyyy-MM-dd'),
    })
  }

  const stageStudents = useMemo(() => {
    const list = funnel?.students?.[stage] ?? []
    const query = studentSearch.trim().toLowerCase()
    if (!query) return list
    return list.filter((student) => (
      student.full_name.toLowerCase().includes(query)
      || student.email.toLowerCase().includes(query)
      || String(student.user_id).includes(query)
      || student.courses.some((course) => course.toLowerCase().includes(query))
    ))
  }, [funnel, stage, studentSearch])

  const totalStudentPages = Math.max(1, Math.ceil(stageStudents.length / studentPageSize))
  const safeStudentPage = Math.min(Math.max(1, studentPage), totalStudentPages)
  const pagedStageStudents = useMemo(() => {
    const start = (safeStudentPage - 1) * studentPageSize
    return stageStudents.slice(start, start + studentPageSize)
  }, [safeStudentPage, stageStudents, studentPageSize])

  const exportCourseResultsExcel = async () => {
    if (!funnel) return
    const [XLSX, { formatDataWorksheet }] = await Promise.all([
      import('xlsx-js-style'),
      import('@/lib/excelFormatting'),
    ])

    const rangeSelected = Boolean(dateRange.fromDate && dateRange.toDate)
    const rangeLabel = rangeSelected ? formatCompletionRangeLabel(dateRange) : 'All time'
    const completionsToExport = currentSummary ? currentSummary.rows : completionRecords

    const summaryRows = [
      ['ExceedCE Course Completions Report'],
      [`Selected courses: ${funnel.selectedCourses.length} | Date filter: ${rangeLabel}`],
      [],
      ['Course', 'LMS ID', 'All-Time Enrolled', 'All-Time Started', 'All-Time Completed', ...(currentSummary ? [`Completed (${rangeLabel})`] : [])],
      ...funnel.courseStats.map((course) => [
        course.name,
        course.id,
        course.enrolled,
        course.started,
        course.completed,
        ...(currentSummary ? [currentSummary.byCourse.get(course.name) || 0] : []),
      ]),
      [],
      [
        'Unique Students Across Selected Courses',
        '',
        funnel.enrolled,
        funnel.started,
        funnel.completed,
        ...(currentSummary ? [currentSummary.completions] : []),
      ],
    ]
    const summaryWorksheet = XLSX.utils.aoa_to_sheet(summaryRows)
    formatDataWorksheet(summaryWorksheet, {
      titleRow: 0,
      headerRow: 3,
      dataEndRow: 3 + funnel.courseStats.length,
      columnWidths: [52, 12, 18, 18, 20, ...(currentSummary ? [26] : [])],
    })

    const completionExportRows = completionsToExport.map((row) => [
      row.user_id,
      row.full_name || '',
      row.email || '',
      row.course,
      formatCompletionDate(row.date_completed),
    ])
    const completionsWorksheet = XLSX.utils.aoa_to_sheet([
      [`Course Completions (${rangeLabel})`],
      ['User ID', 'Student Name', 'Email', 'Course', 'Completed Date'],
      ...completionExportRows,
    ])
    formatDataWorksheet(completionsWorksheet, {
      titleRow: 0,
      headerRow: 1,
      dataEndRow: completionExportRows.length + 1,
      columnWidths: [12, 28, 34, 48, 16],
    })

    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, summaryWorksheet, 'Course Summary')
    XLSX.utils.book_append_sheet(workbook, completionsWorksheet, 'Completions')
    XLSX.writeFile(workbook, 'exceedce-course-completions.xlsx')
  }

  const exportComparisonExcel = async () => {
    if (!comparisonSummaryOne || !comparisonSummaryTwo) return
    const [XLSX, { formatDataWorksheet }] = await Promise.all([
      import('xlsx-js-style'),
      import('@/lib/excelFormatting'),
    ])
    const firstRangeLabel = formatCompletionRangeLabel(comparisonRangeOne)
    const secondRangeLabel = formatCompletionRangeLabel(comparisonRangeTwo)
    const summaryRows = [
      ['ExceedCE Course Completion Comparison'],
      [`Selected courses: ${funnel?.selectedCourses.length ?? selectedIds.length}`],
      [`First date range: ${firstRangeLabel}`],
      [`Second date range: ${secondRangeLabel}`],
      [],
      ['Metric', firstRangeLabel, secondRangeLabel, 'Change', '% Change'],
      [
        'Course completions',
        comparisonSummaryOne.completions,
        comparisonSummaryTwo.completions,
        formatCompletionChange(comparisonSummaryOne.completions, comparisonSummaryTwo.completions).delta,
        formatCompletionChange(comparisonSummaryOne.completions, comparisonSummaryTwo.completions).percent,
      ],
      [
        'Unique students',
        comparisonSummaryOne.students,
        comparisonSummaryTwo.students,
        formatCompletionChange(comparisonSummaryOne.students, comparisonSummaryTwo.students).delta,
        formatCompletionChange(comparisonSummaryOne.students, comparisonSummaryTwo.students).percent,
      ],
    ]
    const summaryWorksheet = XLSX.utils.aoa_to_sheet(summaryRows)
    formatDataWorksheet(summaryWorksheet, {
      titleRow: 0,
      headerRow: 5,
      dataEndRow: 7,
      columnWidths: [28, 28, 28, 14, 14],
    })

    const courseRows = [
      ['Course Comparison'],
      [],
      ['Course', firstRangeLabel, secondRangeLabel, 'Change'],
      ...courseComparison.map((row) => [
        row.course,
        row.current,
        row.previous,
        formatCompletionChange(row.current, row.previous).delta,
      ]),
    ]
    const courseWorksheet = XLSX.utils.aoa_to_sheet(courseRows)
    formatDataWorksheet(courseWorksheet, {
      titleRow: 0,
      headerRow: 2,
      dataEndRow: courseRows.length - 1,
      columnWidths: [52, 28, 28, 14],
    })

    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, summaryWorksheet, 'Summary')
    XLSX.utils.book_append_sheet(workbook, courseWorksheet, 'Courses')
    XLSX.writeFile(workbook, 'course-completions-comparison.xlsx')
  }

  const exportStageExcel = async () => {
    const [XLSX, { formatDataWorksheet }] = await Promise.all([
      import('xlsx-js-style'),
      import('@/lib/excelFormatting'),
    ])
    const stageLabel = stage.charAt(0).toUpperCase() + stage.slice(1)
    const showCompleted = stage === 'completed'
    const headers = ['User ID', 'Name', 'Email', 'Course(s)', ...(showCompleted ? ['Completed'] : [])]
    const dataRows = stageStudents.map((student) => [
      student.user_id,
      student.full_name || '',
      student.email || '',
      student.courses.join(', '),
      ...(showCompleted ? [formatCompletionDate(student.date_completed)] : []),
    ])
    const worksheet = XLSX.utils.aoa_to_sheet([[`Course Completions — ${stageLabel} Students`], headers, ...dataRows])
    formatDataWorksheet(worksheet, {
      titleRow: 0,
      headerRow: 1,
      dataEndRow: dataRows.length + 1,
      columnWidths: [12, 28, 36, 60, ...(showCompleted ? [16] : [])],
    })
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, stageLabel)
    XLSX.writeFile(workbook, `course-${stage}-students.xlsx`)
  }

  const allVisibleSelected = filteredCatalog.length > 0 && filteredCatalog.every((course) => selectedIdSet.has(course.id))

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <CalendarCheck2 className="h-8 w-8 text-emerald-500" />
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Course Completions</h1>
            <p className="text-sm text-muted-foreground">
              Select one or more ExceedCE courses to view Enrolled / Started / Completed funnels, compare date ranges, and export results
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => void exportCourseResultsExcel()}
            disabled={!funnel || funnelLoading}
          >
            <Download className="mr-2 h-4 w-4" />
            Export Excel
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              void loadCatalog(true)
              if (selectedIds.length > 0) void loadFunnel(true)
            }}
            disabled={catalogLoading || funnelLoading}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${catalogLoading || funnelLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Select Courses</CardTitle>
              <p className="text-sm text-muted-foreground">
                Check multiple ExceedCE courses ({catalog.length} available) and click Load Completions
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{selectedIds.length} selected</Badge>
              <Button
                onClick={() => void loadFunnel(false)}
                disabled={funnelLoading || selectedIds.length === 0}
              >
                {funnelLoading ? 'Loading...' : `Load Completions (${selectedIds.length})`}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {catalogError ? <p className="text-sm text-red-600">{catalogError}</p> : null}

          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search courses by name or LMS ID..."
                value={courseSearch}
                onChange={(event) => setCourseSearch(event.target.value)}
                aria-label="Search ExceedCE courses"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={allVisibleSelected ? clearVisibleCourses : selectVisibleCourses}
                disabled={filteredCatalog.length === 0}
              >
                {allVisibleSelected ? <Square className="mr-1.5 h-3.5 w-3.5" /> : <CheckSquare className="mr-1.5 h-3.5 w-3.5" />}
                {allVisibleSelected ? `Uncheck visible (${filteredCatalog.length})` : `Select visible (${filteredCatalog.length})`}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={selectAllCatalog}
                disabled={catalog.length === 0 || selectedIds.length === catalog.length}
              >
                Select all ({catalog.length})
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearSelection}
                disabled={selectedIds.length === 0}
              >
                Clear ({selectedIds.length})
              </Button>
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/40 p-2">
            {catalogLoading ? (
              <p className="p-4 text-sm text-muted-foreground">Loading ExceedCE course catalog...</p>
            ) : filteredCatalog.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No courses match your search.</p>
            ) : (
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredCatalog.map((course) => {
                  const checked = selectedIdSet.has(course.id)
                  return (
                    <label
                      key={course.id}
                      className={`flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-2 text-sm transition-colors ${
                        checked ? 'border-teal-500 bg-teal-50/70' : 'border-transparent bg-white hover:border-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600"
                        checked={checked}
                        onChange={() => toggleCourse(course.id)}
                      />
                      <span className="min-w-0 leading-snug">
                        <span className="block break-words font-medium text-slate-900">{course.name}</span>
                        <span className="text-xs text-slate-500">ID: {course.id}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {funnelError ? (
        <Card className="border-red-200 bg-red-50/60">
          <CardContent className="pt-6 text-sm text-red-700">{funnelError}</CardContent>
        </Card>
      ) : null}

      {!funnel && !funnelLoading ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Select one or more courses above and click <strong>Load Completions</strong> to view the funnel, compare date ranges, and export results.
          </CardContent>
        </Card>
      ) : null}

      {funnel ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Course Student Funnel</CardTitle>
              <p className="text-sm text-muted-foreground">
                Unique Enrolled, Started, and Completed students across the selected ExceedCE courses
              </p>
            </CardHeader>
            <CardContent>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Badge variant="outline">Selected courses: {funnel.selectedCourses.length}</Badge>
                <Badge variant="outline">Completion records: {funnel.totalCompletionRecords.toLocaleString()}</Badge>
                {funnel.failedCourses.length > 0 ? (
                  <Badge variant="warning">{funnel.failedCourses.length} course(s) failed to load</Badge>
                ) : null}
                {funnelLoading ? <Badge variant="warning">Loading...</Badge> : null}
              </div>
              <div className="h-[52vh] min-h-[360px] w-full rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { stage: 'Enrolled', students: funnel.enrolled },
                      { stage: 'Started', students: funnel.started },
                      { stage: 'Completed', students: funnel.completed },
                    ]}
                    margin={{ top: 16, right: 24, bottom: 8, left: 8 }}
                    barCategoryGap="30%"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="stage" tick={{ fontSize: 14, fontWeight: 600 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="students" name="Students" radius={[8, 8, 0, 0]}>
                      {[funnel.enrolled, funnel.started, funnel.completed].map((_, index) => (
                        <Cell key={index} fill={['#0891b2', '#f59e0b', '#22c55e'][index]} />
                      ))}
                      <LabelList dataKey="students" position="top" style={{ fontWeight: 600, fill: '#0f172a' }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {funnel.meta?.note ? (
                <p className="mt-2 text-xs text-muted-foreground">{funnel.meta.note}</p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Selected Course Breakdown</CardTitle>
                <p className="text-sm text-muted-foreground">
                  All-time Enrolled, Started, and Completed counts per selected course
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void exportCourseResultsExcel()}>
                <Download className="mr-2 h-4 w-4" />
                Export Spreadsheet
              </Button>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-lg border bg-card">
                <Table className="min-w-[640px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Course</TableHead>
                      <TableHead className="text-right">LMS ID</TableHead>
                      <TableHead className="text-right">Enrolled</TableHead>
                      <TableHead className="text-right">Started</TableHead>
                      <TableHead className="text-right">Completed</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {funnel.courseStats.map((course) => (
                      <TableRow key={course.id}>
                        <TableCell className="font-medium">{course.name}</TableCell>
                        <TableCell className="text-right text-muted-foreground">{course.id}</TableCell>
                        <TableCell className="text-right">{course.enrolled.toLocaleString()}</TableCell>
                        <TableCell className="text-right">{course.started.toLocaleString()}</TableCell>
                        <TableCell className="text-right font-semibold text-emerald-700">{course.completed.toLocaleString()}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Completions by Date Range</CardTitle>
              <p className="text-sm text-muted-foreground">
                Filter completion counts by a date range or compare two separate date ranges for the selected courses.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">Date range</p>
                  <DateRangeFilter value={dateRange} onChange={setDateRange} showLabels={false} />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setComparisonDialogOpen(true)}
                  className="h-10"
                >
                  Compare dates
                </Button>
                {currentSummary ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void exportCourseResultsExcel()}
                    className="h-10"
                  >
                    <Download className="mr-2 h-4 w-4" />
                    Export Range Excel
                  </Button>
                ) : null}
              </div>

              {!currentSummary ? (
                <p className="text-sm text-muted-foreground">Select a complete date range to view filtered completions.</p>
              ) : (
                <>
                  <div className="overflow-x-auto rounded-lg border bg-card">
                    <Table className="min-w-[420px]">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Metric</TableHead>
                          <TableHead className="text-right">{formatCompletionRangeLabel(dateRange)}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {[
                          { label: 'Course completions', value: currentSummary.completions },
                          { label: 'Unique students', value: currentSummary.students },
                        ].map((metric) => (
                          <TableRow key={metric.label}>
                            <TableCell className="font-medium">{metric.label}</TableCell>
                            <TableCell className="text-right">{metric.value.toLocaleString()}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  {currentSummary.byCourse.size > 0 ? (
                    <div className="overflow-x-auto rounded-lg border bg-card">
                      <Table className="min-w-[420px]">
                        <TableHeader>
                          <TableRow>
                            <TableHead>Course</TableHead>
                            <TableHead className="text-right">Completions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {Array.from(currentSummary.byCourse.entries())
                            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                            .map(([course, completions]) => (
                              <TableRow key={course}>
                                <TableCell className="font-medium">{course}</TableCell>
                                <TableCell className="text-right">{completions.toLocaleString()}</TableCell>
                              </TableRow>
                            ))}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">No completions found in this date range.</p>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle>Student List</CardTitle>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Input
                  className="w-full sm:w-56"
                  placeholder="Search student, email, course..."
                  value={studentSearch}
                  onChange={(event) => {
                    setStudentSearch(event.target.value)
                    setStudentPage(1)
                  }}
                  aria-label="Search students"
                />
                <Select
                  value={stage}
                  onValueChange={(value) => {
                    setStage(value as FunnelStage)
                    setStudentPage(1)
                  }}
                >
                  <SelectTrigger className="w-full sm:w-48">
                    <SelectValue placeholder="Stage" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="enrolled">Enrolled ({funnel.enrolled})</SelectItem>
                    <SelectItem value="started">Started ({funnel.started})</SelectItem>
                    <SelectItem value="completed">Completed ({funnel.completed})</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  onClick={() => void exportStageExcel()}
                  disabled={funnelLoading || stageStudents.length === 0}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Export Excel
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <Badge variant="outline">{stageStudents.length} students</Badge>
              <div className="overflow-x-auto rounded-lg border bg-card">
                <Table className="min-w-[900px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>User ID</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Course(s)</TableHead>
                      {stage === 'completed' ? <TableHead>Completed</TableHead> : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {stageStudents.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={stage === 'completed' ? 5 : 4} className="text-center text-sm text-muted-foreground">
                          No students found for this stage.
                        </TableCell>
                      </TableRow>
                    ) : null}

                    {pagedStageStudents.map((student) => (
                      <TableRow key={student.user_id}>
                        <TableCell className="font-medium">{student.user_id}</TableCell>
                        <TableCell>{student.full_name || '-'}</TableCell>
                        <TableCell>{student.email || '-'}</TableCell>
                        <TableCell className="max-w-[360px] truncate" title={student.courses.join(', ')}>
                          {student.courses.join(', ') || '-'}
                        </TableCell>
                        {stage === 'completed' ? <TableCell>{formatCompletionDate(student.date_completed)}</TableCell> : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {stageStudents.length > studentPageSize ? (
                <PaginationControls
                  page={safeStudentPage}
                  totalPages={totalStudentPages}
                  totalItems={stageStudents.length}
                  pageSize={studentPageSize}
                  pageSizeOptions={[50, 100, 200]}
                  onPageChange={setStudentPage}
                  onPageSizeChange={(size) => {
                    setStudentPageSize(size)
                    setStudentPage(1)
                  }}
                />
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : null}

      <Dialog open={comparisonDialogOpen} onOpenChange={setComparisonDialogOpen}>
        <DialogContent
          className="max-h-[90vh] overflow-y-auto sm:max-w-6xl"
          onInteractOutside={(event) => {
            if (event.target instanceof Element && event.target.closest('[data-radix-popper-content-wrapper]')) {
              event.preventDefault()
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Compare completions across two date ranges</DialogTitle>
            <DialogDescription>
              Select two date ranges to compare completion counts for the selected courses.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-xs text-muted-foreground">First date range</p>
              <DateRangeFilter value={comparisonRangeOne} onChange={setComparisonRangeOne} showLabels={false} modal />
            </div>
            <div>
              <p className="mb-1 text-xs text-muted-foreground">Second date range</p>
              <DateRangeFilter value={comparisonRangeTwo} onChange={setComparisonRangeTwo} showLabels={false} modal />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={setComparisonPreviousYear}
              disabled={!comparisonRangeOne.fromDate || !comparisonRangeOne.toDate}
            >
              Same period last year
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void exportComparisonExcel()}
              disabled={!comparisonSummaryOne || !comparisonSummaryTwo}
            >
              <Download className="mr-2 h-4 w-4" />
              Export Excel
            </Button>
          </div>
          {!comparisonSummaryOne || !comparisonSummaryTwo ? (
            <p className="text-sm text-muted-foreground">Select both complete date ranges to see the comparison.</p>
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-lg border bg-card">
                <Table className="min-w-[640px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Metric</TableHead>
                      <TableHead className="text-right">{formatCompletionRangeLabel(comparisonRangeOne)}</TableHead>
                      <TableHead className="text-right">{formatCompletionRangeLabel(comparisonRangeTwo)}</TableHead>
                      <TableHead className="text-right">Change</TableHead>
                      <TableHead className="text-right">% Change</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[
                      { label: 'Course completions', first: comparisonSummaryOne.completions, second: comparisonSummaryTwo.completions },
                      { label: 'Unique students', first: comparisonSummaryOne.students, second: comparisonSummaryTwo.students },
                    ].map((metric) => {
                      const change = formatCompletionChange(metric.first, metric.second)
                      return (
                        <TableRow key={metric.label}>
                          <TableCell className="font-medium">{metric.label}</TableCell>
                          <TableCell className="text-right">{metric.first.toLocaleString()}</TableCell>
                          <TableCell className="text-right">{metric.second.toLocaleString()}</TableCell>
                          <TableCell className="text-right">{change.delta}</TableCell>
                          <TableCell className="text-right">{change.percent}</TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="h-64 w-full rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { period: formatCompletionRangeLabel(comparisonRangeOne), completions: comparisonSummaryOne.completions },
                      { period: formatCompletionRangeLabel(comparisonRangeTwo), completions: comparisonSummaryTwo.completions },
                    ]}
                    margin={{ top: 16, right: 24, bottom: 8, left: 8 }}
                    barCategoryGap="40%"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="completions" name="Completions" radius={[8, 8, 0, 0]}>
                      <Cell fill="#22c55e" />
                      <Cell fill="#94a3b8" />
                      <LabelList dataKey="completions" position="top" style={{ fontWeight: 600, fill: '#0f172a' }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {courseComparison.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border bg-card">
                  <Table className="min-w-[640px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Course</TableHead>
                        <TableHead className="text-right">{formatCompletionRangeLabel(comparisonRangeOne)}</TableHead>
                        <TableHead className="text-right">{formatCompletionRangeLabel(comparisonRangeTwo)}</TableHead>
                        <TableHead className="text-right">Change</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {courseComparison.map((row) => (
                        <TableRow key={row.course}>
                          <TableCell className="font-medium">{row.course}</TableCell>
                          <TableCell className="text-right">{row.current.toLocaleString()}</TableCell>
                          <TableCell className="text-right">{row.previous.toLocaleString()}</TableCell>
                          <TableCell className="text-right">{formatCompletionChange(row.current, row.previous).delta}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No completions found in either range.</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="button" onClick={() => setComparisonDialogOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
