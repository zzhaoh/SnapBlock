import type { Point2D } from '../types.js'
import type { CadDocument } from './document.js'
import { docGetVisibleEntities } from './document.js'
import { entitySnapPoints, nearestPointOnEntity } from './entity.js'
import { isEntityVisible } from './layer.js'
import type { SnapMode, SnapOptions, SnapResult } from './types.js'

const DEFAULT_SNAP_MODES: SnapMode[] = ['endpoint', 'midpoint', 'center', 'nearest', 'grid']

export const DEFAULT_SNAP_OPTIONS: SnapOptions = {
  modes: DEFAULT_SNAP_MODES,
  tolerance: 0.8,
  gridSize: 1,
}

/** 捕捉引擎（参考 LibreCAD RS_Snap） */
export function findSnap(
  doc: CadDocument,
  cursor: Point2D,
  options: SnapOptions = DEFAULT_SNAP_OPTIONS,
): SnapResult | null {
  const candidates: SnapResult[] = []
  const tol = options.tolerance

  if (options.modes.includes('grid') && options.gridSize) {
    const gridPoint = snapToGrid(cursor, options.gridSize)
    const dist = Math.hypot(gridPoint.x - cursor.x, gridPoint.y - cursor.y)
    if (dist <= tol) {
      candidates.push({ point: gridPoint, mode: 'grid', distance: dist })
    }
  }

  const snapModes = options.modes.filter(
    (m): m is 'endpoint' | 'midpoint' | 'center' | 'nearest' =>
      m === 'endpoint' || m === 'midpoint' || m === 'center' || m === 'nearest',
  )

  for (const entity of docGetVisibleEntities(doc)) {
    if (!isEntityVisible(doc.layers, entity.layerId, entity.visible !== false)) continue
    if (options.excludeEntityIds?.includes(entity.id)) continue

    if (snapModes.includes('endpoint') || snapModes.includes('midpoint') || snapModes.includes('center')) {
      const modes = snapModes.filter((m) => m !== 'nearest') as (
        | 'endpoint'
        | 'midpoint'
        | 'center'
      )[]
      const points = entitySnapPoints(entity, modes)
      const endpointPts = modes.includes('endpoint') ? entitySnapPoints(entity, ['endpoint']) : []
      const midPts = modes.includes('midpoint') ? entitySnapPoints(entity, ['midpoint']) : []
      const centerPts = modes.includes('center') ? entitySnapPoints(entity, ['center']) : []
      const endpointTol = Math.max(tol, options.endpointTolerance ?? tol)
      for (const pt of points) {
        const dist = Math.hypot(pt.x - cursor.x, pt.y - cursor.y)
        const isEndpoint = endpointPts.some(
          (ep) => Math.hypot(ep.x - pt.x, ep.y - pt.y) < 1e-6,
        )
        const effectiveTol = isEndpoint ? endpointTol : tol
        if (dist > effectiveTol) continue
        let mode: SnapMode = 'endpoint'
        if (midPts.some((m) => Math.hypot(m.x - pt.x, m.y - pt.y) < 1e-6)) mode = 'midpoint'
        if (centerPts.some((c) => Math.hypot(c.x - pt.x, c.y - pt.y) < 1e-6)) mode = 'center'
        const endpointBias = mode === 'endpoint' ? -0.001 : 0
        candidates.push({ point: pt, mode, entityId: entity.id, distance: dist + endpointBias })
      }
    }

    if (snapModes.includes('nearest')) {
      const { point, distSq } = nearestPointOnEntity(entity, cursor.x, cursor.y)
      const dist = Math.sqrt(distSq)
      if (dist <= tol) {
        candidates.push({ point, mode: 'nearest', entityId: entity.id, distance: dist })
      }
    }
  }

  if (options.modes.includes('intersection')) {
    const intersections = findEntityIntersections(doc, cursor, tol)
    candidates.push(...intersections)
  }

  if (options.modes.includes('orthogonal') && options.orthogonalOrigin) {
    const ortho = snapOrthogonal(cursor, options.orthogonalOrigin)
    const dist = Math.hypot(ortho.x - cursor.x, ortho.y - cursor.y)
    if (dist <= tol * 2) {
      candidates.push({ point: ortho, mode: 'orthogonal', distance: dist })
    }
  }

  if (candidates.length === 0) return null
  candidates.sort((a, b) => a.distance - b.distance)
  return candidates[0]!
}

export function snapToGrid(point: Point2D, gridSize: number): Point2D {
  return {
    x: Math.round(point.x / gridSize) * gridSize,
    y: Math.round(point.y / gridSize) * gridSize,
  }
}

function snapOrthogonal(cursor: Point2D, origin: Point2D): Point2D {
  const dx = cursor.x - origin.x
  const dy = cursor.y - origin.y
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: cursor.x, y: origin.y }
  }
  return { x: origin.x, y: cursor.y }
}

function findEntityIntersections(doc: CadDocument, cursor: Point2D, tolerance: number): SnapResult[] {
  const results: SnapResult[] = []
  const lines = docGetVisibleEntities(doc).filter(
    (e) => e.type === 'line' || e.type === 'constructionLine',
  )

  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i]!
      const b = lines[j]!
      if (a.type !== 'line' && a.type !== 'constructionLine') continue
      if (b.type !== 'line' && b.type !== 'constructionLine') continue

      const pt = lineLineIntersection(a.start, a.end, b.start, b.end)
      if (!pt) continue
      const dist = Math.hypot(pt.x - cursor.x, pt.y - cursor.y)
      if (dist <= tolerance) {
        results.push({ point: pt, mode: 'intersection', distance: dist })
      }
    }
  }
  return results
}

function lineLineIntersection(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): Point2D | null {
  const dax = a2.x - a1.x
  const day = a2.y - a1.y
  const dbx = b2.x - b1.x
  const dby = b2.y - b1.y
  const denom = dax * dby - day * dbx
  if (Math.abs(denom) < 1e-9) return null
  const t = ((b1.x - a1.x) * dby - (b1.y - a1.y) * dbx) / denom
  const u = ((b1.x - a1.x) * day - (b1.y - a1.y) * dax) / denom
  if (t < 0 || t > 1 || u < 0 || u > 1) return null
  return { x: a1.x + t * dax, y: a1.y + t * day }
}

export function resolvePointer(
  doc: CadDocument,
  cursor: Point2D,
  snapEnabled: boolean,
  options?: SnapOptions,
): Point2D {
  if (!snapEnabled) return cursor
  const snap = findSnap(doc, cursor, options)
  return snap?.point ?? cursor
}

export const SNAP_MODE_LABELS: Record<SnapMode, string> = {
  endpoint: '端点',
  midpoint: '中点',
  center: '圆心',
  nearest: '最近点',
  intersection: '交点',
  orthogonal: '正交',
  grid: '网格',
}
