import { useEffect, useRef } from 'react'

/**
 * React 19 registers root-level wheel listeners as passive, so an onWheel
 * handler cannot stop the host page from scrolling or zooming. Attach the
 * forwarding listener directly with { passive: false } instead.
 */
export function useNativeWheel(
  ref: React.RefObject<HTMLImageElement | null>,
  handler: (event: WheelEvent) => void,
  active = true,
): void {
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  useEffect(() => {
    const element = ref.current
    if (!active || element === null) return
    const listener = (event: WheelEvent) => { handlerRef.current(event) }
    element.addEventListener('wheel', listener, { passive: false })
    return () => element.removeEventListener('wheel', listener)
  }, [ref, active])
}
