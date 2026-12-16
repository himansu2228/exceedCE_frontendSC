import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertCircle, CalendarClock, CheckCircle2, Loader2, RefreshCw, Save } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  getHawaiiEarnedCreditDates,
  getHawaiiPortalCourses,
  getHawaiiSubmittedAttendees,
  updateHawaiiEarnedCreditDate,
  updateHawaiiSubmittedCompletionDate,
  type HawaiiEarnedCreditDate,
  type HawaiiPortalCourse,
  type HawaiiSubmittedAttendee,
} from '@/lib/api'

function toDateInputValue(value: string | null): string {
  if (!value) return ''
  const dateOnly = value.match(/^(\d{4}-\d{2}-\d{2})/)
  if (dateOnly) return dateOnly[1]

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Pacific/Honolulu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function HawaiiSubmittedCreditsEditor() {
  const [courses, setCourses] = useState<HawaiiPortalCourse[]>([])
  const [selectedCourseId, setSelectedCourseId] = useState('')
  const [attendees, setAttendees] = useState<HawaiiSubmittedAttendee[]>([])
  const [earnedCredits, setEarnedCredits] = useState<Record<string, HawaiiEarnedCreditDate>>({})
  const [search, setSearch] = useState('')
  const [draftDates, setDraftDates] = useState<Record<string, string>>({})
  const [draftEarnedDates, setDraftEarnedDates] = useState<Record<string, string>>({})
  const [loadingCourses, setLoadingCourses] = useState(true)
  const [loadingAttendees, setLoadingAttendees] = useState(false)
  const [savingAttendeeId, setSavingAttendeeId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [earnedCreditError, setEarnedCreditError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const loadCourses = useCallback(async () => {
    setLoadingCourses(true)
    setError(null)
    try {
      const response = await getHawaiiPortalCourses()
      setCourses(response.courses)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load Hawaii courses')
    } finally {
      setLoadingCourses(false)
    }
  }, [])

  const loadAttendees = useCallback(async (courseId: string) => {
    if (!courseId) {
      setAttendees([])
      setEarnedCredits({})
      setDraftDates({})
      setDraftEarnedDates({})
      setEarnedCreditError(null)
      return
    }
    setLoadingAttendees(true)
    setError(null)
    setEarnedCreditError(null)
    setNotice(null)
    try {
      const response = await getHawaiiSubmittedAttendees(courseId)
      setAttendees(response.attendees)
      setDraftDates(Object.fromEntries(
        response.attendees.map((attendee) => [attendee.id, toDateInputValue(attendee.completionDate)]),
      ))
      try {
        const earnedResponse = await getHawaiiEarnedCreditDates(courseId)
        setEarnedCredits(Object.fromEntries(
          earnedResponse.credits.map((credit) => [credit.attendee_id, credit]),
        ))
        setDraftEarnedDates(Object.fromEntries(
          earnedResponse.credits.map((credit) => [credit.attendee_id, toDateInputValue(credit.credit_earned_date)]),
        ))
      } catch (loadError) {
        setEarnedCredits({})
        setDraftEarnedDates({})
        setEarnedCreditError(loadError instanceof Error ? loadError.message : 'Could not load Hawaii earned-credit dates')
      }
    } catch (loadError) {
      setAttendees([])
      setEarnedCredits({})
      setDraftDates({})
      setDraftEarnedDates({})
      setError(loadError instanceof Error ? loadError.message : 'Could not load submitted Hawaii credits')
    } finally {
      setLoadingAttendees(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    getHawaiiPortalCourses()
      .then((response) => {
        if (active) setCourses(response.courses)
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load Hawaii courses')
      })
      .finally(() => {
        if (active) setLoadingCourses(false)
      })
    return () => {
      active = false
    }
  }, [])

  const selectedCourse = courses.find((course) => course.id === selectedCourseId)
  const visibleAttendees = useMemo(() => {
    const needle = search.trim().toUpperCase().replace(/[\s-]+/g, '')
    if (!needle) return attendees
    return attendees.filter((attendee) =>
      attendee.licenseNumber.toUpperCase().replace(/[\s-]+/g, '').includes(needle),
    )
  }, [attendees, search])

  const handleSave = async (attendee: HawaiiSubmittedAttendee) => {
    const completionDate = draftDates[attendee.id] || ''
    const previousDate = toDateInputValue(attendee.completionDate)
    if (!selectedCourse || !completionDate || completionDate === previousDate) return

    const confirmed = window.confirm(
      `Update the submitted Hawaii credit for ${attendee.licenseNumber || 'this attendee'}?\n\n`
      + `Course: ${selectedCourse.title}\n`
      + `Date: ${previousDate || 'not set'} → ${completionDate}\n\n`
      + 'Only the completion date will change; the credit will not be submitted again.',
    )
    if (!confirmed) return

    setSavingAttendeeId(attendee.id)
    setError(null)
    setNotice(null)
    try {
      const result = await updateHawaiiSubmittedCompletionDate(selectedCourse.id, attendee.id, completionDate)
      await loadAttendees(selectedCourse.id)
      setNotice(result.message)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update the submitted completion date')
    } finally {
      setSavingAttendeeId(null)
    }
  }

  const handleSaveEarnedCreditDate = async (attendee: HawaiiSubmittedAttendee) => {
    const earnedCredit = earnedCredits[attendee.id]
    const creditEarnedDate = draftEarnedDates[attendee.id] || ''
    const previousDate = toDateInputValue(earnedCredit?.credit_earned_date || null)
    if (!selectedCourse || earnedCredit?.status !== 'available' || !creditEarnedDate || creditEarnedDate === previousDate) return

    const confirmed = window.confirm(
      `Update the official Hawaii Credit Earned Date for ${attendee.licenseNumber || 'this attendee'}?\n\n`
      + `Course: ${selectedCourse.title}\n`
      + `Date: ${previousDate || 'not set'} → ${creditEarnedDate}\n\n`
      + 'Only Credit Earned Date will change; the credit will not be submitted again.',
    )
    if (!confirmed) return

    setSavingAttendeeId(attendee.id)
    setError(null)
    setEarnedCreditError(null)
    setNotice(null)
    try {
      const result = await updateHawaiiEarnedCreditDate(selectedCourse.id, attendee.id, creditEarnedDate)
      await loadAttendees(selectedCourse.id)
      setNotice(result.message)
    } catch (saveError) {
      setEarnedCreditError(saveError instanceof Error ? saveError.message : 'Could not update the Hawaii Credit Earned Date')
    } finally {
      setSavingAttendeeId(null)
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5" />
            Edit Submitted Hawaii Credit
          </CardTitle>
          <CardDescription>
            Change the completion date on an existing submitted credit. This updates the date only and does not submit the credit again.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-[280px] flex-1 space-y-1.5 text-sm font-medium">
            Hawaii course
            <select
              aria-label="Hawaii course"
              className="h-10 w-full rounded-md border border-zinc-300/90 bg-white px-3 text-sm"
              value={selectedCourseId}
              disabled={loadingCourses || loadingAttendees || savingAttendeeId !== null}
              onChange={(event) => {
                setSelectedCourseId(event.target.value)
                setSearch('')
                void loadAttendees(event.target.value)
              }}
            >
              <option value="">Select a course</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.course_number ? `${course.course_number} — ` : ''}{course.title}
                </option>
              ))}
            </select>
          </label>
          <Button type="button" variant="outline" onClick={loadCourses} disabled={loadingCourses || savingAttendeeId !== null}>
            <RefreshCw className={loadingCourses ? 'mr-2 h-4 w-4 animate-spin' : 'mr-2 h-4 w-4'} />
            Refresh courses
          </Button>
        </div>

        {selectedCourseId && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Badge variant="secondary">
              {loadingAttendees ? 'Loading…' : `${attendees.length} submitted credit(s)`}
            </Badge>
            <Input
              className="max-w-xs"
              aria-label="Search submitted credits by license"
              placeholder="Find license number"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              disabled={loadingAttendees}
            />
          </div>
        )}

        {notice && (
          <Alert className="border-emerald-500/50 bg-emerald-50/90 text-emerald-800 [&>svg]:text-emerald-600">
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>Date Updated</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Could Not Complete</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {loadingAttendees ? (
          <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading submitted credits…
          </div>
        ) : selectedCourseId && visibleAttendees.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="px-2 py-3">License</th>
                  <th className="px-2 py-3">Current completion date</th>
                  <th className="px-2 py-3">Correct date</th>
                  <th className="px-2 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleAttendees.map((attendee) => {
                  const currentDate = toDateInputValue(attendee.completionDate)
                  const draftDate = draftDates[attendee.id] || ''
                  const saving = savingAttendeeId === attendee.id
                  return (
                    <tr key={attendee.id} className="border-b last:border-none">
                      <td className="px-2 py-3 font-medium">{attendee.licenseNumber || 'Unknown license'}</td>
                      <td className="px-2 py-3">{currentDate || '—'}</td>
                      <td className="px-2 py-3">
                        <Input
                          type="date"
                          aria-label={`Correct completion date for ${attendee.licenseNumber}`}
                          value={draftDate}
                          onChange={(event) => setDraftDates((current) => ({ ...current, [attendee.id]: event.target.value }))}
                          disabled={savingAttendeeId !== null}
                        />
                      </td>
                      <td className="px-2 py-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleSave(attendee)}
                          disabled={!draftDate || draftDate === currentDate || savingAttendeeId !== null}
                        >
                          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                          Save date
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : selectedCourseId ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {attendees.length === 0 ? 'No submitted credits found for this course.' : 'No submitted credits match that license.'}
          </p>
        ) : (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Select the course, then find the submitted credit by license number.
          </p>
        )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5" />
            Edit Hawaii Credit Earned Date
          </CardTitle>
          <CardDescription>
            Update the official portal’s earned-credit date for the selected course and submitted license. This is separate from the completion date and does not resubmit the credit.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {earnedCreditError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Could Not Load or Update Earned Date</AlertTitle>
              <AlertDescription>{earnedCreditError}</AlertDescription>
            </Alert>
          )}

          {!selectedCourseId ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              Select a course above to load its official earned-credit dates.
            </p>
          ) : loadingAttendees ? (
            <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading earned-credit dates…
            </div>
          ) : visibleAttendees.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="px-2 py-3">License</th>
                    <th className="px-2 py-3">Current portal earned date</th>
                    <th className="px-2 py-3">Correct earned date</th>
                    <th className="px-2 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAttendees.map((attendee) => {
                    const earnedCredit = earnedCredits[attendee.id]
                    const currentDate = toDateInputValue(earnedCredit?.credit_earned_date || null)
                    const draftDate = draftEarnedDates[attendee.id] || ''
                    const saving = savingAttendeeId === attendee.id
                    const canUpdate = earnedCredit?.status === 'available'
                    return (
                      <tr key={attendee.id} className="border-b last:border-none">
                        <td className="px-2 py-3 font-medium">{attendee.licenseNumber || 'Unknown license'}</td>
                        <td className="px-2 py-3">
                          {earnedCredit?.status === 'ambiguous'
                            ? 'Multiple records; update disabled'
                            : earnedCredit?.status === 'missing'
                              ? 'No earned-credit record found'
                              : currentDate || 'Not set'}
                        </td>
                        <td className="px-2 py-3">
                          <Input
                            type="date"
                            aria-label={`Correct earned date for ${attendee.licenseNumber}`}
                            value={draftDate}
                            onChange={(event) => setDraftEarnedDates((current) => ({ ...current, [attendee.id]: event.target.value }))}
                            disabled={!canUpdate || savingAttendeeId !== null}
                          />
                        </td>
                        <td className="px-2 py-3 text-right">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => void handleSaveEarnedCreditDate(attendee)}
                            disabled={!canUpdate || !draftDate || draftDate === currentDate || savingAttendeeId !== null}
                          >
                            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Save earned date
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : selectedCourseId ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              No submitted credits match the selected license search.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
