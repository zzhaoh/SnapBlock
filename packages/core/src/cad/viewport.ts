import type { Point2D } from '../types.js'
import type { ViewportTransform } from './types.js'

/** 视口坐标变换（WCS ↔ 屏幕，参考 CAD viewport） */
export function worldToScreen(point: Point2D, viewport: ViewportTransform): Point2D {
  return {
    x: point.x * viewport.scale + viewport.offsetX,
    y: point.y * viewport.scale + viewport.offsetY,
  }
}

export function screenToWorld(point: Point2D, viewport: ViewportTransform): Point2D {
  return {
    x: (point.x - viewport.offsetX) / viewport.scale,
    y: (point.y - viewport.offsetY) / viewport.scale,
  }
}

export function createViewport(
  scale = 1,
  offsetX = 40,
  offsetY = 40,
): ViewportTransform {
  return { scale, offsetX, offsetY }
}

/** 屏幕像素容差 → 世界坐标容差 */
export function pixelToleranceToWorld(pixels: number, viewport: ViewportTransform): number {
  return pixels / viewport.scale
}

/** 适应包围盒到视口 */
export function fitBoundsToViewport(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  viewportSize: { width: number; height: number },
  padding = 40,
): ViewportTransform {
  const contentW = bounds.maxX - bounds.minX || 1
  const contentH = bounds.maxY - bounds.minY || 1
  const availW = viewportSize.width - padding * 2
  const availH = viewportSize.height - padding * 2
  const scale = Math.min(availW / contentW, availH / contentH, 20)
  const offsetX = padding - bounds.minX * scale
  const offsetY = padding - bounds.minY * scale
  return { scale, offsetX, offsetY }
}

export function zoomAtPoint(
  viewport: ViewportTransform,
  screenPoint: Point2D,
  factor: number,
  minScale = 0.05,
  maxScale = 50,
): ViewportTransform {
  const newScale = Math.max(minScale, Math.min(maxScale, viewport.scale * factor))
  const worldBefore = screenToWorld(screenPoint, viewport)
  const offsetX = screenPoint.x - worldBefore.x * newScale
  const offsetY = screenPoint.y - worldBefore.y * newScale
  return { scale: newScale, offsetX, offsetY }
}

export function panViewport(
  viewport: ViewportTransform,
  dx: number,
  dy: number,
): ViewportTransform {
  return {
    ...viewport,
    offsetX: viewport.offsetX + dx,
    offsetY: viewport.offsetY + dy,
  }
}
