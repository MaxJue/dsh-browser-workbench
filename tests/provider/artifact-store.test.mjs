import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ArtifactStore, artifactReadByteLimit, encodeArtifactReadData } from '../../src/provider/artifact-store.ts'

test('artifactReadByteLimit keeps reads inside the tool output budget', () => {
  assert.equal(artifactReadByteLimit(undefined, 12000), 9000)
  assert.equal(artifactReadByteLimit(4096, 12000), 4096)
  assert.equal(artifactReadByteLimit(50000, 12000), 9000)
  assert.equal(artifactReadByteLimit(0, 12000), 1)
  assert.equal(artifactReadByteLimit(Number.NaN, 12000), 9000)
})

test('encodeArtifactReadData returns lossless JSON for text and binary payloads', () => {
  assert.deepEqual(encodeArtifactReadData(Buffer.from('hello')), { encoding: 'utf8', text: 'hello' })
  assert.deepEqual(encodeArtifactReadData(Buffer.from([0, 1, 2, 255])), { encoding: 'base64', base64: 'AAEC/w==' })
  const data = encodeArtifactReadData(Buffer.from('中文', 'utf8'))
  assert.equal(data.encoding, 'utf8')
  assert.equal(data.text, '中文')
})

test('ArtifactStore reads saved data within the configured limit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-browser-workbench-artifacts-'))
  try {
    const store = new ArtifactStore(root, 1024)
    const saved = await store.save('session-a', 'text', 'note.txt', 'hello')
    assert.equal(saved.bytes, 5)
    const read = await store.read('session-a', saved.artifactId, 8)
    assert.equal(read.data.toString('utf8'), 'hello')
    await assert.rejects(() => store.read('session-a', saved.artifactId, 4), /too large/)
    assert.deepEqual(store.list('session-a').map(item => item.name), ['note.txt'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
