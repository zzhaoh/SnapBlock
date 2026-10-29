import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBrowserPlatform } from './browser.js'

const content = '0\r\nSECTION\r\n2\r\nENTITIES\r\n0\r\nENDSEC\r\n0\r\nEOF\r\n'

function mockDownload() {
  const anchor = { href: '', download: '', click: vi.fn(), remove: vi.fn() }
  const createElement = vi.fn(() => anchor)
  const appendChild = vi.fn()
  const createObjectURL = vi.fn((_blob: Blob) => 'blob:dxf-download')
  const revokeObjectURL = vi.fn()
  vi.stubGlobal('document', { createElement, body: { appendChild } })
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
  return { anchor, createElement, appendChild, createObjectURL, revokeObjectURL }
}

describe('browser file downloads', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('localStorage', {})
  })

  afterEach(() => {
    vi.runAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('downloads the exact DXF content with a safe filename and MIME type', async () => {
    const { anchor, createElement, appendChild, createObjectURL, revokeObjectURL } = mockDownload()
    anchor.click.mockImplementation(() => {
      expect(appendChild).toHaveBeenCalledWith(anchor)
      expect(revokeObjectURL).not.toHaveBeenCalled()
    })

    await createBrowserPlatform().exportDxfFile('../泳衣.DXF', content)

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    const blob = createObjectURL.mock.calls[0][0]
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('image/vnd.dxf')
    expect(await blob.text()).toBe(content)
    expect(createElement).toHaveBeenCalledWith('a')
    expect(anchor.href).toBe('blob:dxf-download')
    expect(anchor.download).toBe('.._泳衣.dxf')
    expect(anchor.click).toHaveBeenCalledTimes(1)
    expect(anchor.remove).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).not.toHaveBeenCalled()

    vi.runAllTimers()
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:dxf-download')
  })

  it('keeps JSON download filename, content and MIME unchanged', async () => {
    const { anchor, createObjectURL, revokeObjectURL } = mockDownload()
    const json = '{"name":"泳衣"}'

    await createBrowserPlatform().exportProjectFile('custom.JSON', json)

    const blob = createObjectURL.mock.calls[0][0]
    expect(blob.type).toBe('application/json')
    expect(await blob.text()).toBe(json)
    expect(anchor.download).toBe('custom.JSON')
    expect(anchor.click).toHaveBeenCalledTimes(1)
    expect(anchor.remove).toHaveBeenCalledTimes(1)
    vi.runAllTimers()
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:dxf-download')
  })

  it('removes the anchor and releases the URL when clicking fails', async () => {
    const { anchor, revokeObjectURL } = mockDownload()
    const error = new Error('download failed')
    anchor.click.mockImplementation(() => { throw error })

    await expect(createBrowserPlatform().exportDxfFile('pattern', content)).rejects.toThrow(error)

    expect(anchor.remove).toHaveBeenCalledTimes(1)
    vi.runAllTimers()
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:dxf-download')
  })

  it('releases the URL even if creating the anchor fails', async () => {
    const { createElement, revokeObjectURL } = mockDownload()
    const error = new Error('DOM unavailable')
    createElement.mockImplementation(() => { throw error })

    await expect(createBrowserPlatform().exportDxfFile('pattern', content)).rejects.toThrow(error)

    vi.runAllTimers()
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:dxf-download')
  })
})
