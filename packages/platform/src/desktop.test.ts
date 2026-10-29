import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDesktopPlatform } from '../../../apps/desktop/src/platform.js'

const { save, writeTextFile } = vi.hoisted(() => ({
  save: vi.fn(),
  writeTextFile: vi.fn(),
}))

// Tauri 依赖属于 desktop 包，从其 node_modules 解析到同一模块再 mock。
vi.mock('../../../apps/desktop/node_modules/@tauri-apps/plugin-dialog', () => ({ save }))
vi.mock('../../../apps/desktop/node_modules/@tauri-apps/plugin-fs', () => ({ writeTextFile }))
// 使用平台源码，避免测试依赖预先构建的 dist。
vi.mock('@snapblock/platform', async () => ({
  ...await import('./types.js'),
  ...await import('./workspace-browser.js'),
}))

describe('desktop file exports', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('localStorage', {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('offers a DXF filter and writes exact content to the selected path', async () => {
    const path = 'C:\\exports\\selected.dxf'
    const content = '0\r\nSECTION\r\n0\r\nEOF\r\n'
    save.mockResolvedValue(path)
    writeTextFile.mockResolvedValue(undefined)

    await createDesktopPlatform().exportDxfFile('C:\\drafts\\泳衣.DXF', content)

    expect(save).toHaveBeenCalledExactlyOnceWith({
      defaultPath: 'C__drafts_泳衣.dxf',
      filters: [{ name: 'DXF 文件', extensions: ['dxf'] }],
    })
    expect(writeTextFile).toHaveBeenCalledExactlyOnceWith(path, content)
  })

  it('does not write when the DXF save dialog is cancelled', async () => {
    save.mockResolvedValue(null)

    await createDesktopPlatform().exportDxfFile(' ', 'DXF content')

    expect(save).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: 'project.dxf' }))
    expect(writeTextFile).not.toHaveBeenCalled()
  })

  it('propagates save dialog errors without writing', async () => {
    const error = new Error('dialog failed')
    save.mockRejectedValue(error)

    await expect(createDesktopPlatform().exportDxfFile('pattern', 'DXF')).rejects.toThrow(error)

    expect(writeTextFile).not.toHaveBeenCalled()
  })

  it('propagates write errors', async () => {
    const error = new Error('write failed')
    save.mockResolvedValue('C:\\exports\\pattern.dxf')
    writeTextFile.mockRejectedValue(error)

    await expect(createDesktopPlatform().exportDxfFile('pattern', 'DXF')).rejects.toThrow(error)
  })

  it('preserves the existing JSON save options and content', async () => {
    const path = 'C:\\exports\\project.snapblock.json'
    const content = '{"projects":[]}'
    save.mockResolvedValue(path)

    await createDesktopPlatform().exportProjectFile('project', content)

    expect(save).toHaveBeenCalledExactlyOnceWith({
      defaultPath: 'project.snapblock.json',
      filters: [{ name: 'SnapBlock 项目', extensions: ['snapblock.json', 'json'] }],
    })
    expect(writeTextFile).toHaveBeenCalledExactlyOnceWith(path, content)
  })
})
