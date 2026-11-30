import {
  autoLayoutPieces, piecesToWorldSpace, validatePatternPiece,
  buildPieceMeasurementReport, edgeLength,
} from '@snapblock/core'

/** Require control handles and bulge values for each declared curve kind. */
function validateCurves(piece) {
  piece.vertices.forEach((v, i) => {
    const next = piece.vertices[(i + 1) % piece.vertices.length]
    if ((v.outgoing === 'quadratic' || v.outgoing === 'cubic') && !v.handleOut)
      throw new Error(`${piece.id} 边 ${i} 缺少出向控制柄`)
    if (v.outgoing === 'cubic' && !next.handleIn)
      throw new Error(`${piece.id} 边 ${i} 的终点缺少入向控制柄`)
    if (v.outgoing === 'arc' && (!v.arcBulge || Math.abs(v.arcBulge) < 1e-6))
      throw new Error(`${piece.id} 边 ${i} 缺少有效圆弧参数`)
  })
}

/** Validate seam references and compare paired edge lengths with the requested ratio. */
function checkSeams(garment) {
  const byId = new Map(garment.pieces.map(p => [p.id, p]))
  return garment.seams.map(seam => {
    /** Measure a continuous sequence of edges belonging to one existing piece. */
    function length(ref) {
      const piece = byId.get(ref.pieceId)
      if (!piece || ref.edges.some(i => i >= piece.vertices.length)) throw new Error('缝合关系引用了不存在的裁片或边')
      for (let i = 1; i < ref.edges.length; i++) {
        if (ref.edges[i] !== (ref.edges[i - 1] + 1) % piece.vertices.length)
          throw new Error('配缝边必须按轮廓顺序连续排列')
      }
      return ref.edges.reduce((sum, i) => sum + edgeLength(piece.vertices, i, true), 0)
    }
    if (seam.a.pieceId === seam.b.pieceId && seam.a.edges.some(i => seam.b.edges.includes(i)))
      throw new Error('同一条边不能与自身配缝')
    const lengthA = length(seam.a), lengthB = length(seam.b)
    const deviationCm = Math.abs(lengthA * seam.ratio - lengthB)
    return { ...seam, lengthA, lengthB, deviationCm, valid: deviationCm <= seam.toleranceCm }
  })
}

/** Produce editable garments, geometry reports and construction notes from validated JSON. */
export function generateFreeform(input) {
  const reports = [], warnings = []
  let pieceCount = 0, vertexCount = 0
  for (const garment of input.garments) {
    pieceCount += garment.pieces.length
    vertexCount += garment.pieces.reduce((n, p) => n + p.vertices.length, 0)
  }
  if (pieceCount > 100 || vertexCount > 2048) throw new Error('单次最多 100 个裁片和 2048 个顶点，请拆分项目')
  const garments = input.garments.map((g, index) => {
    if (new Set(g.pieces.map(p => p.id)).size !== g.pieces.length) throw new Error('同件服装的裁片编号不能重复')
    g.pieces.forEach(validateCurves)
    const pieces = g.pieces.map(({ id, name, vertices, grainAngle, defaultSeamAllowance }) =>
      ({ id, name, vertices, grainAngle, defaultSeamAllowance }))
    const geometry = pieces.map(p => validatePatternPiece(p, { checkSeam: true }))
    const seams = checkSeams(g)
    if (!g.seams.length) warnings.push(`${g.label}：未提供配缝关系，尚未校验装配关系。`)
    reports.push({ garment: g.label, valid: geometry.every(r => r.valid) && seams.every(r => r.valid),
      geometry, seams, measurements: pieces.map(buildPieceMeasurementReport) })
    return { id: `${input.id}-${index}`, label: g.label, blockId: 'custom-pattern', params: {},
      fabricId: input.fabricId, editablePieces: piecesToWorldSpace(pieces, autoLayoutPieces(pieces)),
      isUserEdited: true, historyPast: [], historyFuture: [],
      construction: { notes: g.notes, seams: g.seams,
        pieces: g.pieces.map(({ id, cutCount, material, notes }) => ({ id, cutCount, material, notes })) } }
  })
  return { garments, reports, warnings }
}
