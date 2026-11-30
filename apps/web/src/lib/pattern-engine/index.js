import Ajv from 'ajv'
import catalog from '../../contracts/catalog.json'
import { ALL_BLOCKS } from '@snapblock/blocks'
import { generateFreeform } from './freeform.js'
import { DEFAULT_FABRICS, autoLayoutPieces, piecesToWorldSpace, validatePatternPiece,
 buildPieceMeasurementReport, edgeLength, flattenVertices } from '@snapblock/core'

const templates = ALL_BLOCKS.filter(b => catalog.templates.some(t => t.id === b.id))
const validate = new Ajv({allErrors:true, validateFormats:false}).compile(catalog.requestSchema)
const contractVersion = catalog.contractVersion

/** Preserve deterministic seam checks for the legacy bikini template protocol. */
function checkSeams(blockId, pieces, params) {
  const checks = []
  /** Record the length deviation between a pair of template edges. */
  function compare(a, ai, b, bi, ratio = 1) {
    const left = pieces.find(p => p.id === a)
    const right = pieces.find(p => p.id === b)
    if (!left || !right) throw new Error('模板缺失必需裁片')
    const lengthA = edgeLength(left.vertices, ai, true)
    const lengthB = edgeLength(right.vertices, bi, true)
    const deviationCm = Math.abs(lengthA * ratio - lengthB)
    checks.push({ a, edgeA: ai, b, edgeB: bi, ratio, lengthA, lengthB, deviationCm,
      valid: deviationCm <= 0.1, toleranceCm: 0.1 })
  }
  if (blockId === 'swim-bikini-bottom') {
    compare('front', 4, 'back', 4)
    for (const id of ['front', 'back']) {
      const piece = pieces.find(p => p.id === id)
      for (let i = 0; i < piece.vertices.length; i++) compare(id, i, `${id}-lining`, i, params.liningScale)
    }
  } else {
    for (let i = 0; i < 3; i++) {
      compare('cup-left', i, 'cup-right', i)
      compare('cup-left', i, 'cup-left-lining', i)
      compare('cup-right', i, 'cup-right-lining', i)
    }
  }
  return checks
}

/** Validate v1/v2 input and emit a portable project, reports and SVG preview. */
export function generate(input) {
  if (!validate(input)) throw new Error(`协议校验失败：${JSON.stringify(validate.errors)}`)
  if (input.protocolVersion === 1 && new Set(input.garments.map(g => g.blockId)).size !== input.garments.length) throw new Error('模板不能重复')
  const fabric = DEFAULT_FABRICS.find(f => f.id === input.fabricId)
  const reports = []
  const freeform = input.protocolVersion === 2 ? generateFreeform(input) : null
  if (freeform) reports.push(...freeform.reports)
  const garments = freeform?.garments ?? input.garments.map((g, index) => {
    const block = templates.find(b => b.id === g.blockId)
    const pieces = block.generate(input.measurements, g.params, fabric)
    for (const piece of pieces) {
      piece.defaultSeamAllowance ??= 0.6
      if (!piece.vertices.every(v => Number.isFinite(v.x) && Number.isFinite(v.y))) throw new Error('生成坐标非法')
    }
    const geometry = pieces.map(p => validatePatternPiece(p, { checkSeam: true }))
    const seams = checkSeams(block.id, pieces, g.params)
    const valid = geometry.every(r => r.valid) && seams.every(r => r.valid)
    reports.push({ blockId: block.id, valid, geometry, seams, measurements: pieces.map(buildPieceMeasurementReport) })
    return { id: `${input.id}-${index}`, label: g.label, blockId: block.id, params: g.params,
      fabricId: fabric.id, editablePieces: piecesToWorldSpace(pieces, autoLayoutPieces(pieces)),
      isUserEdited: true, historyPast: [], historyFuture: [] }
  })
  const now = input.updatedAt ?? input.createdAt ?? new Date().toISOString()
  const project = { id: input.id, name: input.name, measurements: input.measurements, garments, createdAt: input.createdAt ?? now, updatedAt: now }
  const outlines = garments.flatMap((g, gi) => g.editablePieces.map(p =>
    flattenVertices(p.vertices, true, 24).map(v => ({ x: v.x, y: v.y + gi * 100 }))))
  const points = outlines.flat()
  const minX = Math.min(...points.map(p => p.x)) - 2
  const minY = Math.min(...points.map(p => p.y)) - 2
  const width = Math.max(...points.map(p => p.x)) - minX + 2
  const height = Math.max(...points.map(p => p.y)) - minY + 2
  const paths = outlines.map(vs => `<polygon points="${vs.map(v => `${v.x},${v.y}`).join(' ')}"/>`).join('')
  return { valid: reports.every(r => r.valid), project, reports,
    metadata: { protocolVersion: input.protocolVersion, contractVersion, unit: 'cm',
      fabric, assumptions: input.assumptions,
      warnings: [...(freeform?.warnings ?? []), '仅为试样初版，几何校验不代表款式还原、工艺完整或穿着合体性通过；需专业审核和实物试样。'] },
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}"><g fill="#edf3ff" stroke="#284f85" stroke-width="0.2">${paths}</g></svg>` }
}
