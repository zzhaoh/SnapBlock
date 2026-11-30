import { test } from 'vitest'
import assert from 'node:assert/strict'
import { generate } from './index.js'
import definitions from '../../contracts/catalog.json'
/** Exercise the same pure function used by the browser without starting a child process. */
const run = (data,args=[]) => {try{return {status:0,stdout:JSON.stringify(args.includes('--catalog')?definitions:generate(data)),stderr:''}}catch(e){return {status:1,stdout:'',stderr:e.message}}}
const catalog = JSON.parse(run(null, ['--catalog']).stdout)
/** Construct a valid protocol fixture for geometry regressions. */
function spec() {
  return { protocolVersion: 1, unit: 'cm', id: 'test-project', name: '协议测试',
    measurements: { height: 165, neck: 34, bust: 86, waist: 68, hip: 92, shoulder: 38,
      backLength: 38, thigh: 54, knee: 36, armLength: 56, inseam: 72 },
    fabricId: catalog.fabrics[0].id, assumptions: ['需要专业试样'],
    garments: catalog.templates.map(b => ({ blockId: b.id, label: b.name, params: b.defaultParams })) }
}
test('真实模板通过协议、几何与配对边检查，输出兼容项目', () => {
  const r = run(spec())
  assert.equal(r.status, 0, r.stderr)
  const out = JSON.parse(r.stdout)
  assert.equal(out.valid, true)
  assert.equal(out.project.garments.length, 2)
  assert.equal(out.metadata.contractVersion, catalog.contractVersion)
  assert.match(out.previewSvg, /^<svg /)
})
test('拒绝越界、未知参数、重复模板和缺失尺寸', () => {
  for (const mutate of [
    s => { s.garments[0].params.cupWidth = 999 },
    s => { s.garments[0].params.code = 'process.exit()' },
    s => { s.garments[1] = s.garments[0] },
    s => { delete s.measurements.hip },
    s => { s.unit = 'mm' },
  ]) {
    const s = spec(); mutate(s)
    assert.notEqual(run(s).status, 0)
  }
})
