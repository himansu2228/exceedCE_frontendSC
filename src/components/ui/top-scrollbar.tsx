import { useEffect, useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

type TopScrollbarContainerProps = {
  /** Classes for the scrolling container (the element that used to carry overflow-x-auto). */
  className?: string
  children: ReactNode
}

/**
 * A horizontally scrollable container with a second scrollbar above it.
 * The original bottom scrollbar is kept; both stay in sync. The top bar only
 * shows when the content is wider than the container.
 */
export function TopScrollbarContainer({ className, children }: TopScrollbarContainerProps) {
  const topRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [contentWidth, setContentWidth] = useState(0)
  const [overflowing, setOverflowing] = useState(false)

  useEffect(() => {
    const body = bodyRef.current
    if (!body || typeof ResizeObserver === "undefined") return
    // ResizeObserver reports once on observe, then on every size change.
    const observer = new ResizeObserver(() => {
      setContentWidth(body.scrollWidth)
      setOverflowing(body.scrollWidth > body.clientWidth + 1)
    })
    observer.observe(body)
    Array.from(body.children).forEach((child) => observer.observe(child))
    return () => observer.disconnect()
  }, [children])

  const syncFromTop = () => {
    const top = topRef.current
    const body = bodyRef.current
    if (top && body && body.scrollLeft !== top.scrollLeft) body.scrollLeft = top.scrollLeft
  }

  const syncFromBody = () => {
    const top = topRef.current
    const body = bodyRef.current
    if (top && body && top.scrollLeft !== body.scrollLeft) top.scrollLeft = body.scrollLeft
  }

  return (
    <>
      <div
        ref={topRef}
        aria-hidden="true"
        data-testid="top-scrollbar"
        onScroll={syncFromTop}
        className={cn("shrink-0 overflow-x-auto overflow-y-hidden", !overflowing && "hidden")}
      >
        <div style={{ width: contentWidth, height: 1 }} />
      </div>
      <div ref={bodyRef} onScroll={syncFromBody} className={className}>
        {children}
      </div>
    </>
  )
}
