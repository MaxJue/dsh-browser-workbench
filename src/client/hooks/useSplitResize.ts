import { useEffect, useRef, useState } from 'react'
import type { BrowserSplitViewInput } from '../../domain/protocol.ts'
import type { BrowserTranslate } from '../locale.ts'

export function useSplitResize(
  hostRatio = 0.5,
  splitOrientation: 'top-bottom' | 'left-right' = 'top-bottom',
  runSplitView: (input: BrowserSplitViewInput) => Promise<unknown>,
  t: BrowserTranslate,
) {
  const [splitRatio, setSplitRatio] = useState(hostRatio)
  const splitContainerRef = useRef<HTMLDivElement>(null)
  const dragCleanupRef = useRef<(() => void) | undefined>(undefined)

  useEffect(() => {
    setSplitRatio(hostRatio)
  }, [hostRatio])

  useEffect(() => () => {
    dragCleanupRef.current?.()
    dragCleanupRef.current = undefined
  }, [])

  const beginSplitResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const container = splitContainerRef.current
    if (container === null) return
    dragCleanupRef.current?.()
    const target = event.currentTarget
    const pointerId = event.pointerId
    target.setPointerCapture(pointerId)

    const ratioAt = (pointer: PointerEvent) => {
      const rect = container.getBoundingClientRect()
      const raw =
        splitOrientation === 'left-right'
          ? (pointer.clientX - rect.left) / Math.max(rect.width, 1)
          : (pointer.clientY - rect.top) / Math.max(rect.height, 1)
      return Math.min(Math.max(raw, 0.4), 0.6)
    }

    const move = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      setSplitRatio(ratioAt(pointer))
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', cancel)
      if (target.hasPointerCapture(pointerId)) {
        try { target.releasePointerCapture(pointerId) } catch {}
      }
      if (dragCleanupRef.current === cleanup) dragCleanupRef.current = undefined
    }

    const finish = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      cleanup()
      const ratio = ratioAt(pointer)
      setSplitRatio(ratio)
      void runSplitView({ action: 'ratio', ratio, notifyAgent: true })
    }

    const cancel = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      cleanup()
      setSplitRatio(hostRatio)
    }

    dragCleanupRef.current = cleanup
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', cancel)
  }

  const adjustSplitByKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    let ratio = splitRatio
    const increaseKey = splitOrientation === 'left-right' ? 'ArrowRight' : 'ArrowDown'
    const decreaseKey = splitOrientation === 'left-right' ? 'ArrowLeft' : 'ArrowUp'

    if (event.key === increaseKey) ratio = Math.min(ratio + 0.02, 0.6)
    else if (event.key === decreaseKey) ratio = Math.max(ratio - 0.02, 0.4)
    else if (event.key === 'Home') ratio = 0.4
    else if (event.key === 'End') ratio = 0.6
    else return

    event.preventDefault()
    setSplitRatio(ratio)
    void runSplitView({ action: 'ratio', ratio, notifyAgent: true })
  }

  const dividerProps = {
    onPointerDown: beginSplitResize,
    onKeyDown: adjustSplitByKey,
    role: 'separator' as const,
    tabIndex: 0,
    'aria-label': splitOrientation === 'left-right' ? t('split.leftRight') : t('split.topBottom'),
    'aria-orientation': (splitOrientation === 'left-right' ? 'vertical' : 'horizontal') as 'vertical' | 'horizontal',
    'aria-valuemin': 40,
    'aria-valuemax': 60,
    'aria-valuenow': Math.round(splitRatio * 100),
  }

  return { splitRatio, setSplitRatio, splitContainerRef, beginSplitResize, adjustSplitByKey, dividerProps }
}
