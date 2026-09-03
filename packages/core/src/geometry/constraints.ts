import type { PathVertex, Point2D } from '../types.js'
import { edgeLength, tangentAtVertex } from './metrics.js'
import { getEdgeMode, moveVertex, updateArcBulge } from './path.js'

function hypot(dx: number, dy: number): number {
  return Math.hypot(dx, dy)
}

function normalize(v: Point2D): Point2D {
  const len = hypot(v.x, v.y)
  if (len < 1e-9) return { x: 1, y: 0 }
  return { x: v.x / len, y: v.y / len }
}

function cross2d(a: Point2D, b: Point2D): number {
  return a.x * b.y - a.y * b.x
}

function dot2d(a: Point2D, b: Point2D): number {
  return a.x * b.x + a.y * b.y
}

function rotateVec(v: Point2D, angle: number): Point2D {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return { x: v.x * cos - v.y * sin, y: v.x * sin + v.y * cos }
}

function rotateAround(p: Point2D, center: Point2D, angle: number): Point2D {
  const dx = p.x - center.x
  const dy = p.y - center.y
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  }
}

function scaleFromAnchor(p: Point2D, anchor: Point2D, ratio: number): Point2D {
  return {
    x: anchor.x + (p.x - anchor.x) * ratio,
    y: anchor.y + (p.y - anchor.y) * ratio,
  }
}

function arcLengthForTheta(chord: number, theta: number): number {
  if (Math.abs(theta) < 1e-9) return chord
  const radius = chord / (2 * Math.sin(theta / 2))
  return radius * Math.abs(theta)
}

export function setLineEdgeLength(
  vertices: PathVertex[],
  edgeIndex: number,
  length: number,
  closed = true,
): PathVertex[] {
  const n = vertices.length
  const from = vertices[edgeIndex]!
  const toIdx = closed ? (edgeIndex + 1) % n : edgeIndex + 1
  if (toIdx >= n) return vertices
  const to = vertices[toIdx]!
  const dx = to.x - from.x
  const dy = to.y - from.y
  const len = hypot(dx, dy)
  if (len < 1e-9 || length <= 0) return vertices
  const t = length / len
  return moveVertex(vertices, toIdx, from.x + dx * t, from.y + dy * t)
}

export function setArcLength(
  vertices: PathVertex[],
  edgeIndex: number,
  length: number,
): PathVertex[] {
  const n = vertices.length
  const from = vertices[edgeIndex]!
  const to = vertices[(edgeIndex + 1) % n]!
  const chord = hypot(to.x - from.x, to.y - from.y)
  if (chord < 1e-9 || length <= 0) return vertices

  const sign = (from.arcBulge ?? 0.25) >= 0 ? 1 : -1
  let lo = 1e-6
  let hi = Math.PI * 1.98
  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) / 2
    if (arcLengthForTheta(chord, mid) < length) lo = mid
    else hi = mid
  }
  const theta = (lo + hi) / 2
  return updateArcBulge(vertices, edgeIndex, Math.tan(theta / 4) * sign)
}

export function setArcRadius(
  vertices: PathVertex[],
  edgeIndex: number,
  radius: number,
): PathVertex[] {
  const n = vertices.length
  const from = vertices[edgeIndex]!
  const to = vertices[(edgeIndex + 1) % n]!
  const chord = hypot(to.x - from.x, to.y - from.y)
  if (chord < 1e-9 || radius <= chord / 2) return vertices

  const halfTheta = Math.asin(Math.min(1, chord / (2 * radius)))
  const theta = 2 * halfTheta
  const sign = (from.arcBulge ?? 0.25) >= 0 ? 1 : -1
  return updateArcBulge(vertices, edgeIndex, Math.tan(theta / 4) * sign)
}

export function setArcAngleDeg(
  vertices: PathVertex[],
  edgeIndex: number,
  angleDeg: number,
): PathVertex[] {
  const from = vertices[edgeIndex]!
  const sign = (from.arcBulge ?? 0.25) >= 0 ? 1 : -1
  const theta = (angleDeg * Math.PI) / 180
  if (theta <= 1e-6 || theta >= 2 * Math.PI - 1e-6) return vertices
  return updateArcBulge(vertices, edgeIndex, Math.tan(theta / 4) * sign)
}

export function setEdgeLength(
  vertices: PathVertex[],
  edgeIndex: number,
  length: number,
  closed = true,
): PathVertex[] {
  if (length <= 0) return vertices

  const mode = getEdgeMode(vertices[edgeIndex]!)
  if (mode === 'line') return setLineEdgeLength(vertices, edgeIndex, length, closed)
  if (mode === 'arc') return setArcLength(vertices, edgeIndex, length)

  const n = vertices.length
  const from = vertices[edgeIndex]!
  const toIdx = closed ? (edgeIndex + 1) % n : edgeIndex + 1
  if (toIdx >= n) return vertices

  const current = edgeLength(vertices, edgeIndex, closed)
  if (current < 1e-9) return vertices
  const ratio = length / current

  return vertices.map((v, i) => {
    if (i === toIdx) {
      const scaled = scaleFromAnchor(v, from, ratio)
      return {
        ...scaled,
        ...(v.outgoing ? { outgoing: v.outgoing } : {}),
        ...(v.handleIn ? { handleIn: scaleFromAnchor(v.handleIn, from, ratio) } : {}),
        ...(v.handleOut ? { handleOut: scaleFromAnchor(v.handleOut, from, ratio) } : {}),
      }
    }
    if (i === edgeIndex && v.handleOut) {
      return { ...v, handleOut: scaleFromAnchor(v.handleOut, from, ratio) }
    }
    return { ...v }
  })
}

export function setVertexPosition(
  vertices: PathVertex[],
  index: number,
  x: number,
  y: number,
): PathVertex[] {
  return moveVertex(vertices, index, x, y)
}

export function setVertexInteriorAngle(
  vertices: PathVertex[],
  index: number,
  angleDeg: number,
  closed = true,
): PathVertex[] {
  if (angleDeg <= 0 || angleDeg >= 360) return vertices

  const n = vertices.length
  const v = vertices[index]!
  const nextIdx = closed ? (index + 1) % n : index + 1
  if (nextIdx >= n) return vertices
  const next = vertices[nextIdx]!

  const incoming = normalize(tangentAtVertex(vertices, index, 'in'))
  const outgoing = normalize(tangentAtVertex(vertices, index, 'out'))
  const sign = Math.sign(cross2d(incoming, outgoing)) || 1
  const alphaRad = (angleDeg * Math.PI) / 180
  const targetOut = rotateVec(incoming, sign * (Math.PI - alphaRad))

  const outChord = { x: next.x - v.x, y: next.y - v.y }
  const chordLen = hypot(outChord.x, outChord.y)
  const currentDir =
    chordLen > 1e-9
      ? { x: outChord.x / chordLen, y: outChord.y / chordLen }
      : targetOut

  const delta = Math.atan2(cross2d(currentDir, targetOut), dot2d(currentDir, targetOut))
  const center = { x: v.x, y: v.y }
  const newNext = {
    x: v.x + targetOut.x * chordLen,
    y: v.y + targetOut.y * chordLen,
  }

  return vertices.map((vert, i) => {
    if (i === nextIdx) {
      return {
        ...vert,
        x: newNext.x,
        y: newNext.y,
        ...(vert.handleIn ? { handleIn: rotateAround(vert.handleIn, center, delta) } : {}),
        ...(vert.handleOut ? { handleOut: rotateAround(vert.handleOut, center, delta) } : {}),
      }
    }
    if (i === index && vert.handleOut) {
      return { ...vert, handleOut: rotateAround(vert.handleOut, center, delta) }
    }
    return { ...vert }
  })
}
