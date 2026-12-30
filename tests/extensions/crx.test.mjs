import assert from 'node:assert/strict'
import test from 'node:test'
import { extensionIdFromCrxPackage } from '../../src/extensions/crx.ts'

function varint(value) {
  const bytes = []
  let remaining = value
  while (remaining >= 0x80) {
    bytes.push((remaining & 0x7f) | 0x80)
    remaining >>>= 7
  }
  bytes.push(remaining)
  return Buffer.from(bytes)
}

function uint32(value) {
  const buffer = Buffer.alloc(4)
  buffer.writeUInt32LE(value)
  return buffer
}

test('extensionIdFromCrxPackage reads the signed CRX3 extension ID', () => {
  const idBytes = Buffer.from([...Array(16).keys()])
  const signedHeader = Buffer.concat([varint(10), varint(idBytes.length), idBytes])
  const header = Buffer.concat([varint((10000 << 3) | 2), varint(signedHeader.length), signedHeader])
  const crx = Buffer.concat([Buffer.from('Cr24'), uint32(3), uint32(header.length), header, Buffer.from('zip')])
  const expected = [...idBytes]
    .map(byte => `${String.fromCharCode(97 + (byte >> 4))}${String.fromCharCode(97 + (byte & 15))}`)
    .join('')
  assert.equal(extensionIdFromCrxPackage(crx), expected)
  assert.equal(expected.length, 32)
})

test('extensionIdFromCrxPackage rejects malformed packages', () => {
  assert.throws(() => extensionIdFromCrxPackage(Buffer.from('not a crx')), /not a CRX/)
  assert.throws(() => extensionIdFromCrxPackage(Buffer.concat([Buffer.from('Cr24'), uint32(9), uint32(0)])), /not supported/)
})
