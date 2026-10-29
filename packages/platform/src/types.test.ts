import { describe, expect, it } from 'vitest'
import { DXF_MIME, normalizeDxfFilename, normalizeProjectFilename } from './types.js'

describe('DXF filenames', () => {
  it.each([
    ['', 'project.dxf'],
    [' \t\n ', 'project.dxf'],
    ['.dxf', 'project.dxf'],
    ['..', 'project.dxf'],
    [' 泳衣版图 ', '泳衣版图.dxf'],
    ['pattern.dxf', 'pattern.dxf'],
    ['pattern.DXF', 'pattern.dxf'],
    ['pattern.DxF ', 'pattern.dxf'],
    ['pattern.json', 'pattern.json.dxf'],
    ['pattern.  ', 'pattern.dxf'],
    ['pattern .DXF. ', 'pattern.dxf'],
    ['a<>:"/\\|?*b', 'a_________b.dxf'],
    ['a\u0000\u001f\nb', 'a___b.dxf'],
    ['../drafts/pattern', '.._drafts_pattern.dxf'],
    ['C:\\drafts\\pattern.DXF', 'C__drafts_pattern.dxf'],
    ['CON', '_CON.dxf'],
    ['nul.DXF', '_nul.dxf'],
    ['PRN.backup', '_PRN.backup.dxf'],
    ['aux', '_aux.dxf'],
    ['COM1', '_COM1.dxf'],
    ['LPT9', '_LPT9.dxf'],
    ['COM¹', '_COM¹.dxf'],
    ['console', 'console.dxf'],
    ['COM10', 'COM10.dxf'],
  ])('normalizes %j to %j and remains idempotent', (input, expected) => {
    const filename = normalizeDxfFilename(input)
    expect(filename).toBe(expected)
    expect(normalizeDxfFilename(filename)).toBe(expected)
    expect(filename).not.toMatch(/[<>:"/\\|?*\u0000-\u001f]/)
  })

  it('uses the DXF MIME type', () => {
    expect(DXF_MIME).toBe('image/vnd.dxf')
  })
})

describe('project filenames remain unchanged', () => {
  it.each([
    ['', 'project.snapblock.json'],
    [' project ', 'project.snapblock.json'],
    ['project.json', 'project.json'],
    ['project.snapblock.json', 'project.snapblock.json'],
    ['project.JSON', 'project.JSON.snapblock.json'],
    ['folder/project', 'folder/project.snapblock.json'],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeProjectFilename(input)).toBe(expected)
  })
})
