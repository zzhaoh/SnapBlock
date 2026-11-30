import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { syncProtocol } from './sync-protocol.mjs'

/** Build isolated sources and pins so downloader tests cannot alter the application's real protocol. */
async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'snapblock-protocol-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = path.join(root, 'shared')
  await mkdir(source)
  const bytes = Buffer.from(JSON.stringify({ contractVersion: '1.0.0', inputSchema: {}, draftSchema: {}, requestSchema: {} }))
  const lock = { version: '1.0.0', sha256: createHash('sha256').update(bytes).digest('hex'), urlTemplate: '' }
  await writeFile(path.join(source, 'catalog.json'), bytes)
  await writeFile(path.join(root, 'protocol.lock.json'), JSON.stringify(lock))
  return { root, source, bytes, lock, target: path.join(root, 'apps/web/src/contracts/catalog.json') }
}

test('local synchronization and offline checks preserve exact release bytes', async t => {
  const f = await fixture(t)
  await syncProtocol(f)
  assert.deepEqual(await readFile(f.target), f.bytes)
  await syncProtocol({ root: f.root, check: true })
  await writeFile(f.target, '{}')
  await assert.rejects(syncProtocol({ root: f.root, check: true }), /SHA-256/)
})

test('hash and version mismatches never replace a valid cache', async t => {
  const f = await fixture(t)
  await syncProtocol(f)
  const changed = Buffer.from(f.bytes.toString().replace('1.0.0', '1.1.0'))
  await writeFile(path.join(f.source, 'catalog.json'), changed)
  await assert.rejects(syncProtocol(f), /SHA-256/)
  f.lock.sha256 = createHash('sha256').update(changed).digest('hex')
  await writeFile(path.join(f.root, 'protocol.lock.json'), JSON.stringify(f.lock))
  await assert.rejects(syncProtocol(f), /contractVersion/)
  assert.deepEqual(await readFile(f.target), f.bytes)
})

test('versioned HTTP download and failed refresh keep the pin intact', async t => {
  const f = await fixture(t)
  let status = 200
  const server = createServer((request, response) => {
    assert.equal(request.url, '/v1.0.0/catalog.json')
    response.writeHead(status); response.end(f.bytes)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  f.lock.urlTemplate = `http://127.0.0.1:${server.address().port}/v{version}/catalog.json`
  await writeFile(path.join(f.root, 'protocol.lock.json'), JSON.stringify(f.lock))
  await syncProtocol({ root: f.root })
  status = 503
  await assert.rejects(syncProtocol({ root: f.root, refresh: true }), /503/)
  await syncProtocol({ root: f.root, check: true })
})

test('missing source and unversioned remote configuration fail explicitly', async t => {
  const f = await fixture(t)
  await assert.rejects(syncProtocol({ root: f.root }), /未配置远程/)
  f.lock.urlTemplate = 'https://example.invalid/latest/catalog.json'
  await writeFile(path.join(f.root, 'protocol.lock.json'), JSON.stringify(f.lock))
  await assert.rejects(syncProtocol({ root: f.root }), /latest/)
})

test('explicit pin upgrade replaces the old cached release', async t => {
  const f = await fixture(t)
  await syncProtocol(f)
  const next = Buffer.from(f.bytes.toString().replace('1.0.0', '1.1.0'))
  f.lock.version = '1.1.0'
  f.lock.sha256 = createHash('sha256').update(next).digest('hex')
  await writeFile(path.join(f.root, 'protocol.lock.json'), JSON.stringify(f.lock))
  await writeFile(path.join(f.source, 'catalog.json'), next)
  await syncProtocol(f)
  await syncProtocol({ root: f.root, check: true })
  assert.deepEqual(await readFile(f.target), next)
})

test('redirects never forward private download tokens to another origin', async t => {
  const f = await fixture(t)
  const originalToken = process.env.PROTOCOL_DOWNLOAD_TOKEN
  process.env.PROTOCOL_DOWNLOAD_TOKEN = 'test-token'
  t.after(() => {
    if (originalToken === undefined) delete process.env.PROTOCOL_DOWNLOAD_TOKEN
    else process.env.PROTOCOL_DOWNLOAD_TOKEN = originalToken
  })
  let receivedToken
  const destination = createServer((request, response) => {
    receivedToken = request.headers.authorization
    response.end(f.bytes)
  })
  await new Promise(resolve => destination.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => destination.close(resolve)))
  const source = createServer((request, response) => {
    assert.equal(request.headers.authorization, 'Bearer test-token')
    response.writeHead(302, { Location: `http://127.0.0.1:${destination.address().port}/catalog.json` })
    response.end()
  })
  await new Promise(resolve => source.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => source.close(resolve)))
  await syncProtocol({ root: f.root, source: `http://127.0.0.1:${source.address().port}/catalog.json` })
  assert.equal(receivedToken, undefined)
})
