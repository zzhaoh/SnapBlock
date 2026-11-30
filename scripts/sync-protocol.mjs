import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const defaultRoot = fileURLToPath(new URL('../', import.meta.url))
const maxBytes = 2 * 1024 * 1024
const cachePath = 'apps/web/src/contracts/catalog.json'

/** Read a version pin without allowing implicit latest-version downloads. */
export async function readLock(root) {
  const lock = JSON.parse(await readFile(path.join(root, 'protocol.lock.json'), 'utf8'))
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(lock.version ?? '') ||
      !/^[a-f0-9]{64}$/.test(lock.sha256 ?? '') || typeof lock.urlTemplate !== 'string') {
    throw new Error('protocol.lock.json 必须包含有效的 version、sha256 和 urlTemplate')
  }
  if (lock.urlTemplate && !lock.urlTemplate.includes('{version}')) {
    throw new Error('urlTemplate 必须包含 {version}，不能依赖 latest')
  }
  return lock
}

/** Verify exact bytes and protocol identity before either using or replacing a cached release. */
export function validateCatalog(bytes, lock) {
  if (bytes.length > maxBytes) throw new Error('协议文件超过 2MB')
  if (createHash('sha256').update(bytes).digest('hex') !== lock.sha256) throw new Error('协议 SHA-256 与锁定值不一致')
  const catalog = JSON.parse(bytes.toString('utf8'))
  if (catalog.contractVersion !== lock.version) throw new Error('协议 contractVersion 与锁定版本不一致')
  for (const key of ['inputSchema', 'draftSchema', 'requestSchema']) {
    if (!catalog[key] || typeof catalog[key] !== 'object' || Array.isArray(catalog[key])) {
      throw new Error(`协议缺少 ${key}`)
    }
  }
}

/** Permit HTTPS downloads and loopback HTTP fixtures while rejecting embedded credentials. */
function validateURL(value) {
  const url = new URL(value)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) {
    throw new Error('远程协议必须使用 HTTPS；仅本机测试可使用 HTTP，URL 不可包含账号密码')
  }
  return url
}

/** Download bounded protocol bytes without forwarding a private download token to another origin. */
async function download(source) {
  let url = validateURL(source)
  let token = process.env.PROTOCOL_DOWNLOAD_TOKEN
  const signal = AbortSignal.timeout(30_000)
  for (let redirects = 0; redirects <= 5; redirects++) {
    const response = await fetch(url, {
      redirect: 'manual', signal,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel()
      const location = response.headers.get('location')
      if (!location) throw new Error('协议下载重定向缺少地址')
      const next = validateURL(new URL(location, url).href)
      if (next.origin !== url.origin) token = undefined
      url = next
      continue
    }
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`协议下载失败：HTTP ${response.status}`)
    }
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > maxBytes) throw new Error('协议文件超过 2MB')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }
  throw new Error('协议下载重定向次数过多')
}

/** Fetch a release from a local protocol directory or an explicit versioned download URL. */
async function readSource(source) {
  if (/^https?:\/\//i.test(source)) return download(source)
  if (source.includes('://')) throw new Error('不支持的协议来源')
  const local = path.resolve(source)
  const target = (await stat(local)).isDirectory() ? path.join(local, 'catalog.json') : local
  if ((await stat(target)).size > maxBytes) throw new Error('协议文件超过 2MB')
  return readFile(target)
}

/** Resolve the pinned protocol, retaining the previous cache whenever retrieval or verification fails. */
export async function syncProtocol({ root = defaultRoot, source = '', check = false, refresh = false } = {}) {
  if (check && (source || refresh)) throw new Error('--check 不能与 --source 或 --refresh 同时使用')
  const lock = await readLock(root)
  const target = path.join(root, cachePath)
  if (!source && !refresh) {
    try {
      validateCatalog(await readFile(target), lock)
      return `协议 ${lock.version} 缓存校验通过`
    } catch (error) {
      if (check) throw new Error(`协议缓存无效，请先同步：${error.message}`)
    }
  }
  const location = source || lock.urlTemplate.replaceAll('{version}', lock.version)
  if (!location) throw new Error('未配置远程地址；请使用 --source 指向 Shared 目录，或设置锁文件的 urlTemplate')
  if (!source) validateURL(location)
  const bytes = await readSource(location)
  validateCatalog(bytes, lock)
  await mkdir(path.dirname(target), { recursive: true })
  const temporary = `${target}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, bytes, { flag: 'wx' })
    await rename(temporary, target)
  } finally {
    await rm(temporary, { force: true })
  }
  return `协议 ${lock.version} 已同步并校验`
}

/** Parse the consumer-owned synchronization command without storing local paths or credentials. */
async function main(args) {
  const options = {}
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--check') options.check = true
    else if (args[i] === '--refresh') options.refresh = true
    else if (args[i] === '--source' && args[i + 1]) options.source = args[++i]
    else throw new Error('用法：node scripts/sync-protocol.mjs [--check | --refresh | --source 目录或URL]')
  }
  console.log(await syncProtocol(options))
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1 })
}
