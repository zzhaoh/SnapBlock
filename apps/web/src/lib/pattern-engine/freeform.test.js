import { test } from 'vitest'
import assert from 'node:assert/strict'
import { generate } from './index.js'
import definitions from '../../contracts/catalog.json'
/** Exercise the same pure function used by the browser without starting a child process. */
const run = (data,args=[]) => {try{return {status:0,stdout:JSON.stringify(args.includes('--catalog')?definitions:generate(data)),stderr:''}}catch(e){return {status:1,stdout:'',stderr:e.message}}}
/** Build a curved piece with deterministic seam lengths for browser geometry tests. */
const piece = id => ({ id, name: id, grainAngle: 0, defaultSeamAllowance: 0.6,
  cutCount: 1, material: '面布', notes: ['非对称分片，需试样'],
  vertices: [
    { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 2, y: 2 } },
    { x: 10, y: 0, outgoing: 'line', handleIn: { x: 8, y: 2 } },
    { x: 14, y: 5, outgoing: 'line' }, { x: 11, y: 20, outgoing: 'line' },
    { x: -2, y: 20, outgoing: 'line' }, { x: -4, y: 5, outgoing: 'line' },
  ] })
/** Construct a valid protocol fixture for geometry regressions. */
function spec() {
  return { protocolVersion: 2, unit: 'cm', id: 'custom-test', name: '自由分片试样', brief: '背面采用同长拼接',
    measurements: { height: 165, neck: 34, bust: 86, waist: 68, hip: 92, shoulder: 38,
      backLength: 38, thigh: 54, knee: 36, armLength: 56, inseam: 72 },
    fabricId: 'nylon-spandex-75', assumptions: ['仅验证几何，不代表试穿通过'],
    garments: [{ label: '上衣', pieces: [piece('front'), piece('back')], notes: ['保留裁剪说明'],
      seams: [{ a: { pieceId: 'front', edges: [2] }, b: { pieceId: 'back', edges: [2] },
        ratio: 1, toleranceCm: 0.1, note: '普通拼接' }] }] }
}
test('任意曲线裁片直接生成可编辑项目，保留工艺说明和配缝报告', () => {
  const r = run(spec())
  assert.equal(r.status, 0, r.stderr)
  const out = JSON.parse(r.stdout)
  assert.equal(out.valid, true, JSON.stringify(out.reports))
  assert.equal(out.project.garments[0].blockId, 'custom-pattern')
  assert.equal(out.project.garments[0].editablePieces[0].vertices[0].outgoing, 'cubic')
  assert.equal(out.project.garments[0].construction.pieces[0].cutCount, 1)
  assert.equal(out.reports[0].seams[0].valid, true)
  assert.match(out.previewSvg, /^<svg /)
})
test('不以服装名称或两件模板限制输入，并支持梭织面料', () => {
  const s = spec()
  s.fabricId = 'woven-cotton'
  s.garments = ['连体泳装', '非对称裙装', '拼接运动服'].map(label => ({ ...structuredClone(s.garments[0]), label }))
  const r = run(s)
  assert.equal(r.status, 0, r.stderr)
  const out = JSON.parse(r.stdout)
  assert.equal(out.valid, true)
  assert.equal(out.project.garments.length, 3)
})
test('拒绝不完整曲线、非法数值、重复编号和错误配缝引用', () => {
  for (const mutate of [
    s => { delete s.garments[0].pieces[0].vertices[0].handleOut },
    s => { s.garments[0].pieces[0].vertices[0].x = true },
    s => { s.garments[0].pieces[0].vertices[0].x = 301 },
    s => { s.garments[0].pieces[1].id = 'front' },
    s => { s.garments[0].seams[0].a.pieceId = 'missing' },
    s => { s.garments[0].seams[0].a.edges = [63] },
    s => { s.garments[0].seams[0].a.edges = [0, 2] },
    s => { s.garments[0].seams[0].b = s.garments[0].seams[0].a },
    s => { s.garments[0].pieces[0].code = 'process.exit()' },
    s => { s.garments[0].pieces = [] },
  ]) {
    const s = spec(); mutate(s)
    assert.notEqual(run(s).status, 0)
  }
})
test('长度不匹配和自交会阻止通过，不提供配缝时明确警告', () => {
  const mismatch = spec()
  mismatch.garments[0].pieces[1].vertices[3].y = 25
  assert.equal(JSON.parse(run(mismatch).stdout).valid, false)
  const crossing = spec()
  crossing.garments[0].pieces[0].vertices = [
    { x: 0, y: 0, outgoing: 'line' }, { x: 10, y: 10, outgoing: 'line' },
    { x: 0, y: 10, outgoing: 'line' }, { x: 10, y: 0, outgoing: 'line' },
  ]
  assert.equal(JSON.parse(run(crossing).stdout).valid, false)
  const unpaired = spec(); unpaired.garments[0].seams = []
  const output = JSON.parse(run(unpaired).stdout)
  assert.equal(output.valid, true)
  assert.ok(output.metadata.warnings.some(w => w.includes('未提供配缝关系')))
})
