import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const json = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), {
  status, headers: { 'Content-Type': 'application/json' },
})
const account = (id: number | null) => ({ csrfToken: `token-${id}`, user: id ? { id } : null })

beforeEach(() => vi.resetModules())
afterEach(() => vi.unstubAllGlobals())

describe('云服务会话和版本基线', () => {
  it('写请求先获取 CSRF，登录后轮换，并保留同站点 Cookie', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json(account(null)))
      .mockResolvedValueOnce(json(account(1)))
      .mockResolvedValueOnce(json({ id: 'project' }))
    vi.stubGlobal('fetch', fetcher)
    const { cloudRequest } = await import('./cloud')
    await cloudRequest('auth/login/', 'POST', { phone: '13800000001', code: '000000' })
    await cloudRequest('projects/', 'POST', { document: {} })
    expect(fetcher.mock.calls[0][0]).toBe('/api/auth/session/')
    expect(fetcher.mock.calls[1][1].headers['X-CSRFToken']).toBe('token-null')
    expect(fetcher.mock.calls[2][1].headers['X-CSRFToken']).toBe('token-1')
    expect(fetcher.mock.calls[2][1].credentials).toBe('same-origin')
  })

  it('拒绝代理返回的 200 HTML，不把错误页当作成功数据', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>错误页</html>')))
    const { session } = await import('./cloud')
    await expect(session()).rejects.toThrow('有效 JSON')
  })

  it('版本号保留至跨路由返回，但不会被列表最新版本替换', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(account(1))))
    const cloud = await import('./cloud')
    await cloud.session()
    cloud.rememberProjectBase(1, 'local-project', { id: 'cloud-project', name: '试样', revision: 2 })
    expect((await import('./cloud')).projectBase(1, 'local-project')).toEqual({ id: 'cloud-project', revision: 2 })
    expect(cloud.projectBase(2, 'local-project')).toBeUndefined()
    cloud.forgetProjectBase('cloud-project')
    expect(cloud.projectBase(1, 'local-project')).toBeUndefined()
  })

  it('退出和切换账户清空旧版本基线', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(json(account(1)))
      .mockResolvedValueOnce(json(account(null))).mockResolvedValueOnce(json(account(2)))
    vi.stubGlobal('fetch', fetcher)
    const cloud = await import('./cloud')
    await cloud.session()
    cloud.rememberProjectBase(1, 'local', { id: 'cloud', name: '试样', revision: 1 })
    await cloud.session()
    await cloud.session()
    expect(cloud.projectBase(1, 'local')).toBeUndefined()
    expect(cloud.projectBase(2, 'local')).toBeUndefined()
  })

  it('版本冲突的服务端错误会原样提示', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ detail: '项目已被其他页面更新' }, 400)))
    const { cloudRequest } = await import('./cloud')
    await expect(cloudRequest('projects/')).rejects.toThrow('项目已被其他页面更新')
  })
})
