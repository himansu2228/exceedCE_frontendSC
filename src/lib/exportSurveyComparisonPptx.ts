import type PptxGenJS from 'pptxgenjs'
import { RATING_LEVELS } from './surveyReport'

export interface ComparisonDeckCourse {
  courseName: string
  totalStudents: number
  avgRating: number | null
  lowShare: number | null
  totalRatings: number
  commentsCount: number
  starCounts: number[]
}

export interface ComparisonDeckTotals {
  totalStudents: number
  totalRatings: number
  combinedLowShare: number | null
  totalComments: number
  combinedAvgRating: number | null
}

export interface ComparisonDeckQuestionRow {
  label: string
  scores: Array<number | null>
  avgOverall: number | null
}

interface ComparisonDeckInput {
  courses: ComparisonDeckCourse[]
  totals: ComparisonDeckTotals
  questionRows: ComparisonDeckQuestionRow[]
  dateRangeLabel?: string
}

const SLIDE_W = 13.333
const MARGIN_X = 0.5
const CONTENT_W = SLIDE_W - MARGIN_X * 2
const TABLE_HEADER_FILL = { color: '0F766E' }
const TABLE_BORDER = { type: 'solid' as const, color: 'CBD5E1', pt: 0.75 }

function shortLabel(text: string, max = 22): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}

function addHeader(slide: PptxGenJS.Slide, title: string, subtitle: string) {
  slide.addText(title, {
    x: MARGIN_X,
    y: 0.28,
    w: CONTENT_W,
    h: 0.45,
    fontSize: 22,
    bold: true,
    color: '0F172A',
  })
  slide.addText(subtitle, {
    x: MARGIN_X,
    y: 0.72,
    w: CONTENT_W,
    h: 0.3,
    fontSize: 11.5,
    color: '475569',
  })
}

function scoreCellStyle(score: number | null): { fill: { color: string }; color: string; bold: boolean } {
  if (score === null) return { fill: { color: 'FFFFFF' }, color: '94A3B8', bold: false }
  if (score >= 4.5) return { fill: { color: 'EFF6FF' }, color: '1E40AF', bold: true }
  if (score >= 4.0) return { fill: { color: 'F0FDF4' }, color: '166534', bold: true }
  if (score >= 3.0) return { fill: { color: 'FFFBEB' }, color: '92400E', bold: true }
  return { fill: { color: 'FEF2F2' }, color: '991B1B', bold: true }
}

export async function exportSurveyComparisonDeck({
  courses,
  totals,
  questionRows,
  dateRangeLabel,
}: ComparisonDeckInput) {
  const { default: PptxGenJSRuntime } = await import('pptxgenjs')
  const pptx = new PptxGenJSRuntime()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = 'Course Survey Report Comparison'

  const baseSubtitle = `${courses.length} selected courses · ${totals.totalStudents.toLocaleString()} total student responses${
    dateRangeLabel ? ` · ${dateRangeLabel}` : ''
  }`

  // 1. Summary Table Slides (Comparison table)
  const summaryChunks = chunkArray(courses, 9)
  summaryChunks.forEach((courseChunk, chunkIndex) => {
    const slide = pptx.addSlide()
    addHeader(
      slide,
      chunkIndex === 0 ? 'Course Survey Report Comparison' : 'Course Survey Summary (Continued)',
      baseSubtitle
    )

    let tableStartY = 1.15
    if (chunkIndex === 0) {
      const kpis = [
        { label: 'Courses Compared', value: String(courses.length) },
        { label: 'Total Responses', value: totals.totalStudents.toLocaleString() },
        {
          label: 'Overall Avg Rating',
          value: totals.combinedAvgRating !== null ? `${totals.combinedAvgRating.toFixed(2)} / 5` : '—',
        },
        {
          label: 'Low Ratings (1-2★)',
          value: totals.combinedLowShare !== null ? `${(totals.combinedLowShare * 100).toFixed(1)}%` : '—',
        },
        { label: 'Total Comments', value: totals.totalComments.toLocaleString() },
      ]
      const cardGap = 0.16
      const cardW = (CONTENT_W - cardGap * (kpis.length - 1)) / kpis.length
      kpis.forEach((kpi, idx) => {
        const x = MARGIN_X + idx * (cardW + cardGap)
        slide.addShape(pptx.ShapeType.rect, {
          x,
          y: 1.1,
          w: cardW,
          h: 0.78,
          fill: { color: 'F8FAFC' },
          line: { color: 'CBD5E1', width: 0.75 },
        })
        slide.addText(kpi.label.toUpperCase(), {
          x: x + 0.1,
          y: 1.18,
          w: cardW - 0.2,
          h: 0.22,
          fontSize: 8.5,
          bold: true,
          color: '64748B',
        })
        slide.addText(kpi.value, {
          x: x + 0.1,
          y: 1.42,
          w: cardW - 0.2,
          h: 0.36,
          fontSize: 16,
          bold: true,
          color: '0F172A',
        })
      })
      tableStartY = 2.05
    }

    const headerCells: PptxGenJS.TableCell[] = [
      'Course Name',
      'Responses',
      'Avg (/5)',
      'Low (1-2★)',
      '1★',
      '2★',
      '3★',
      '4★',
      '5★',
      'Comments',
    ].map((text, idx) => ({
      text,
      options: {
        bold: true,
        color: 'FFFFFF',
        fill: TABLE_HEADER_FILL,
        fontSize: 9.5,
        align: idx === 0 ? 'left' : 'center',
        valign: 'middle',
      },
    }))

    const bodyRows: PptxGenJS.TableRow[] = courseChunk.map((c, rIdx) => {
      const rowFill = { color: rIdx % 2 === 0 ? 'FFFFFF' : 'F8FAFC' }
      return [
        { text: c.courseName, options: { fill: rowFill, color: '0F172A', bold: true, fontSize: 9, align: 'left' } },
        { text: c.totalStudents.toLocaleString(), options: { fill: rowFill, color: '1E293B', fontSize: 9.5, align: 'center' } },
        { text: c.avgRating !== null ? `${c.avgRating.toFixed(2)} / 5` : '—', options: { fill: rowFill, color: '1E293B', bold: true, fontSize: 9.5, align: 'center' } },
        { text: c.lowShare !== null ? `${(c.lowShare * 100).toFixed(1)}%` : '—', options: { fill: rowFill, color: 'B91C1C', bold: true, fontSize: 9.5, align: 'center' } },
        { text: String(c.starCounts[0]), options: { fill: { color: 'FEE2E2' }, color: '991B1B', bold: true, fontSize: 9, align: 'center' } },
        { text: String(c.starCounts[1]), options: { fill: { color: 'FFEDD5' }, color: '9A3412', bold: true, fontSize: 9, align: 'center' } },
        { text: String(c.starCounts[2]), options: { fill: { color: 'DCFCE7' }, color: '166534', bold: true, fontSize: 9, align: 'center' } },
        { text: String(c.starCounts[3]), options: { fill: { color: 'F3E8FF' }, color: '6B21A8', bold: true, fontSize: 9, align: 'center' } },
        { text: String(c.starCounts[4]), options: { fill: { color: 'DBEAFE' }, color: '1E40AF', bold: true, fontSize: 9, align: 'center' } },
        { text: c.commentsCount.toLocaleString(), options: { fill: rowFill, color: '334155', fontSize: 9.5, align: 'center' } },
      ]
    })

    const isLastChunk = chunkIndex === summaryChunks.length - 1
    if (isLastChunk) {
      const totalFill = { color: 'CCFBF1' }
      bodyRows.push([
        { text: 'Totals / Overall', options: { fill: totalFill, bold: true, color: '0F172A', fontSize: 9.5, align: 'left' } },
        { text: totals.totalStudents.toLocaleString(), options: { fill: totalFill, bold: true, color: '0F172A', fontSize: 9.5, align: 'center' } },
        { text: totals.combinedAvgRating !== null ? `${totals.combinedAvgRating.toFixed(2)} / 5` : '—', options: { fill: totalFill, bold: true, color: '0F172A', fontSize: 9.5, align: 'center' } },
        { text: totals.combinedLowShare !== null ? `${(totals.combinedLowShare * 100).toFixed(1)}%` : '—', options: { fill: totalFill, bold: true, color: 'B91C1C', fontSize: 9.5, align: 'center' } },
        { text: `${totals.totalRatings.toLocaleString()} total ratings`, options: { colspan: 5, fill: totalFill, color: '334155', fontSize: 9, align: 'center' } },
        { text: totals.totalComments.toLocaleString(), options: { fill: totalFill, bold: true, color: '0F172A', fontSize: 9.5, align: 'center' } },
      ])
    }

    slide.addTable([headerCells, ...bodyRows], {
      x: MARGIN_X,
      y: tableStartY,
      w: CONTENT_W,
      colW: [4.233, 1.0, 1.05, 1.15, 0.72, 0.72, 0.72, 0.72, 0.72, 1.0],
      rowH: 0.42,
      border: TABLE_BORDER,
      margin: [0.05, 0.08, 0.05, 0.08],
      valign: 'middle',
    })
  })

  // 2. Question-by-Question Rating Matrix Slides (Comparison table)
  if (questionRows.length > 0) {
    const courseIndexGroups = chunkArray(courses.map((c, idx) => ({ course: c, idx })), 5)
    const questionChunks = chunkArray(questionRows, 12)

    courseIndexGroups.forEach((courseGroup, groupIdx) => {
      questionChunks.forEach((qChunk, qIdx) => {
        const slide = pptx.addSlide()
        const pageSuffix =
          courseIndexGroups.length > 1 || questionChunks.length > 1
            ? ` (Group ${groupIdx + 1}/${courseIndexGroups.length}, Page ${qIdx + 1}/${questionChunks.length})`
            : ''
        addHeader(
          slide,
          `Rating Question Comparison (/5 Scale)${pageSuffix}`,
          `${questionRows.length} rating questions evaluated across selected courses`
        )

        const courseColW = courseGroup.length <= 3 ? 1.85 : 1.45
        const qColW = CONTENT_W - courseColW * courseGroup.length - 1.2

        const headerCells: PptxGenJS.TableCell[] = [
          {
            text: 'Question Label',
            options: { bold: true, color: 'FFFFFF', fill: TABLE_HEADER_FILL, fontSize: 9.5, align: 'left' },
          },
          ...courseGroup.map(({ course }) => ({
            text: shortLabel(course.courseName, 26),
            options: { bold: true, color: 'FFFFFF', fill: TABLE_HEADER_FILL, fontSize: 9, align: 'center' as const },
          })),
          {
            text: 'Overall Avg',
            options: { bold: true, color: 'FFFFFF', fill: TABLE_HEADER_FILL, fontSize: 9.5, align: 'center' },
          },
        ]

        const rows: PptxGenJS.TableRow[] = qChunk.map((q, rowIdx) => {
          const baseFill = { color: rowIdx % 2 === 0 ? 'FFFFFF' : 'F8FAFC' }
          return [
            { text: q.label, options: { fill: baseFill, color: '0F172A', bold: true, fontSize: 9.5, align: 'left' } },
            ...courseGroup.map(({ idx }) => {
              const score = q.scores[idx] ?? null
              const style = scoreCellStyle(score)
              return {
                text: score !== null ? score.toFixed(2) : '—',
                options: { fill: style.fill, color: style.color, bold: style.bold, fontSize: 9.5, align: 'center' as const },
              }
            }),
            {
              text: q.avgOverall !== null ? q.avgOverall.toFixed(2) : '—',
              options: { fill: baseFill, color: '0F172A', bold: true, fontSize: 9.5, align: 'center' },
            },
          ]
        })

        slide.addTable([headerCells, ...rows], {
          x: MARGIN_X,
          y: 1.15,
          w: CONTENT_W,
          colW: [qColW, ...courseGroup.map(() => courseColW), 1.2],
          rowH: 0.41,
          border: TABLE_BORDER,
          margin: [0.05, 0.08, 0.05, 0.08],
          valign: 'middle',
        })
      })
    })
  }

  // 3. View Analytics Bar Graphs (chunked up to 12 courses per chart slide for readability)
  const chartCourseChunks = chunkArray(courses, 12)

  chartCourseChunks.forEach((chunk, chunkIdx) => {
    const labels = chunk.map((c) => shortLabel(c.courseName, 20))
    const chunkTag = chartCourseChunks.length > 1 ? ` (${chunkIdx + 1}/${chartCourseChunks.length})` : ''
    const catRotate = chunk.length > 5 ? -25 : 0

    // Slide A: Student Responses by Course
    const responsesSlide = pptx.addSlide()
    addHeader(responsesSlide, `Student Responses by Course${chunkTag}`, 'Total respondents per course version')
    responsesSlide.addChart(
      pptx.ChartType.bar,
      [{ name: 'Students', labels, values: chunk.map((c) => c.totalStudents) }],
      {
        x: MARGIN_X,
        y: 1.2,
        w: CONTENT_W,
        h: 5.7,
        barDir: 'col',
        barGapWidthPct: 45,
        chartColors: ['0D9488'],
        showLegend: false,
        showValue: true,
        dataLabelPosition: 'outEnd',
        dataLabelFontSize: 10,
        dataLabelColor: '0F172A',
        catAxisLabelFontSize: 10,
        catAxisLabelRotate: catRotate,
        valAxisMinVal: 0,
        valAxisLabelFontSize: 10,
      }
    )

    // Slide B: Average Rating (/5 Scale)
    const avgSlide = pptx.addSlide()
    addHeader(avgSlide, `Average Rating (/5 Scale)${chunkTag}`, 'Overall weighted mean rating score (Target: 4.00)')
    avgSlide.addChart(
      pptx.ChartType.bar,
      [
        {
          name: 'Average Rating',
          labels,
          values: chunk.map((c) => (c.avgRating !== null ? Number(c.avgRating.toFixed(2)) : 0)),
        },
      ],
      {
        x: MARGIN_X,
        y: 1.2,
        w: CONTENT_W,
        h: 5.7,
        barDir: 'col',
        barGapWidthPct: 45,
        chartColors: ['2563EB'],
        showLegend: false,
        showValue: true,
        dataLabelPosition: 'outEnd',
        dataLabelFormatCode: '0.00',
        dataLabelFontSize: 10,
        dataLabelColor: '0F172A',
        catAxisLabelFontSize: 10,
        catAxisLabelRotate: catRotate,
        valAxisMinVal: 0,
        valAxisMaxVal: 5,
        valAxisMajorUnit: 1,
        valAxisLabelFontSize: 10,
      }
    )
    avgSlide.addText('Target: 4.00 / 5', {
      x: SLIDE_W - 2.6,
      y: 0.72,
      w: 2.1,
      h: 0.3,
      fontSize: 11,
      bold: true,
      color: 'B45309',
      align: 'right',
    })

    // Slide C: Low Rating Share (1-2 Stars %)
    const lowSlide = pptx.addSlide()
    addHeader(
      lowSlide,
      `Low Rating Share (1-2 Stars %)${chunkTag}`,
      'Percentage of unsatisfactory & needs improvement ratings (Threshold: 10%)'
    )
    lowSlide.addChart(
      pptx.ChartType.bar,
      [
        {
          name: 'Low Rating %',
          labels,
          values: chunk.map((c) => (c.lowShare !== null ? Number((c.lowShare * 100).toFixed(1)) : 0)),
        },
      ],
      {
        x: MARGIN_X,
        y: 1.2,
        w: CONTENT_W,
        h: 5.7,
        barDir: 'col',
        barGapWidthPct: 45,
        chartColors: ['DC2626'],
        showLegend: false,
        showValue: true,
        dataLabelPosition: 'outEnd',
        dataLabelFormatCode: '0.0"%"',
        dataLabelFontSize: 10,
        dataLabelColor: '0F172A',
        catAxisLabelFontSize: 10,
        catAxisLabelRotate: catRotate,
        valAxisMinVal: 0,
        valAxisMaxVal: 100,
        valAxisLabelFormatCode: '0"%"',
        valAxisLabelFontSize: 10,
      }
    )
    lowSlide.addText('Threshold: 10%', {
      x: SLIDE_W - 2.6,
      y: 0.72,
      w: 2.1,
      h: 0.3,
      fontSize: 11,
      bold: true,
      color: 'DC2626',
      align: 'right',
    })

    // Slide D: Rating Distribution (100% Stacked)
    const distSlide = pptx.addSlide()
    addHeader(
      distSlide,
      `Rating Distribution (100% Stacked)${chunkTag}`,
      'Breakdown of 1★ to 5★ ratings across compared courses'
    )
    distSlide.addChart(
      pptx.ChartType.bar,
      RATING_LEVELS.map((level, index) => ({
        name: `${level.value} Star${level.value === 1 ? '' : 's'} (${level.label})`,
        labels,
        values: chunk.map((c) => c.starCounts[index]),
      })),
      {
        x: MARGIN_X,
        y: 1.2,
        w: CONTENT_W,
        h: 5.7,
        barDir: 'col',
        barGrouping: 'percentStacked',
        barGapWidthPct: 45,
        chartColors: RATING_LEVELS.map((level) => level.color.slice(1)),
        showLegend: true,
        legendPos: 'b',
        legendFontSize: 10.5,
        catAxisLabelFontSize: 10,
        catAxisLabelRotate: catRotate,
        valAxisLabelFormatCode: '0%',
        valAxisLabelFontSize: 10,
      }
    )
  })

  await pptx.writeFile({ fileName: `survey-comparison-${new Date().toISOString().slice(0, 10)}.pptx` })
}

