// node --test tests/openFiles.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import ts from 'typescript'

// GitHub Actions uses Node 20, which cannot import .ts files directly.
const source = fs.readFileSync(new URL('../electron/openFiles.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText
const { isOpenablePath, queueOpenPaths, takePendingFiles, hasPendingFiles, MAX_OPEN_BYTES } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-open-'))
const cdc = path.join(dir, 'Contract.cdc')
const zip = path.join(dir, 'Pack.ZIP')
fs.writeFileSync(cdc, JSON.stringify({ meta: { mime: 'application/pdf' } }))
fs.writeFileSync(zip, 'PK')

test('only .cdc and .zip paths, never flags', () => {
  assert.equal(isOpenablePath(cdc), true)
  assert.equal(isOpenablePath(zip), true)
  assert.equal(isOpenablePath('C:/x/report.pdf'), false)
  assert.equal(isOpenablePath('--inspect=9229'), false)
  assert.equal(isOpenablePath('-psn_0_123.cdc'), false)
  assert.equal(isOpenablePath(undefined), false)
})

test('argv is filtered, de-duplicated, then read and cleared', () => {
  const added = queueOpenPaths(['C:/Program Files/ConfiShare/ConfiShare.exe', '--allow-file-access', cdc, cdc, zip, path.join(dir, 'missing.cdc')])
  assert.equal(added, 3)
  assert.equal(hasPendingFiles(), true)
  const { files, skipped } = takePendingFiles()
  assert.deepEqual(files.map((f) => f.name), ['Contract.cdc', 'Pack.ZIP'])
  assert.equal(new TextDecoder().decode(files[0].data), fs.readFileSync(cdc, 'utf8'))
  assert.deepEqual(skipped, ['missing.cdc'])
  assert.equal(hasPendingFiles(), false)
  assert.deepEqual(takePendingFiles(), { files: [], skipped: [] })
})

test('folders named .cdc and oversized files are skipped', () => {
  const folder = path.join(dir, 'folder.cdc')
  fs.mkdirSync(folder)
  const big = path.join(dir, 'big.cdc')
  const fd = fs.openSync(big, 'w')
  fs.ftruncateSync(fd, MAX_OPEN_BYTES + 1)
  fs.closeSync(fd)
  queueOpenPaths([folder, big])
  const { files, skipped } = takePendingFiles()
  assert.equal(files.length, 0)
  assert.deepEqual(skipped.sort(), ['big.cdc', 'folder.cdc'])
})
