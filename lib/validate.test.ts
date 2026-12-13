import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatTime } from './format.ts'
import {
  buildListQuery,
  classify,
  csrfBlock,
  isAllowedMediaHost,
  isFileId,
  parseDriveFileId,
  safeAppOrigin,
  safeRange,
  safeRedirectUri,
} from './validate.ts'

const MEDIA =
  "(mimeType = 'application/vnd.google-apps.folder' or mimeType contains 'video/' or mimeType contains 'audio/')"

test('file ids stay inside Drive ids', () => {
  assert.equal(isFileId('abcdefghij'), true)
  assert.equal(isFileId('short'), false)
  assert.equal(isFileId("abc' OR 1=1"), false)
  assert.equal(isFileId('../etc/passwd'), false)
  assert.equal(buildListQuery("root' or '1'='1", ''), null)
})

test('search quotes cannot break out of the Drive query', () => {
  const query = buildListQuery('root', "a' or name contains 'b")
  assert.equal(
    query,
    `trashed = false and name contains 'a\\' or name contains \\'b' and ${MEDIA}`,
  )
  assert.equal(buildListQuery('root', ''), `'root' in parents and trashed = false and ${MEDIA}`)
})

test('origins used for OAuth are only https or local http', () => {
  assert.equal(safeAppOrigin('https://prehraj.example'), 'https://prehraj.example')
  assert.equal(safeAppOrigin('http://127.0.0.1:3210'), 'http://127.0.0.1:3210')
  assert.equal(safeAppOrigin('http://localhost:3000'), 'http://localhost:3000')
  assert.equal(safeAppOrigin('http://192.168.1.5:3000'), null)
  assert.equal(safeAppOrigin('javascript:alert(1)'), null)
  assert.equal(safeAppOrigin('https://user:pass@evil.example'), null)
  assert.equal(safeAppOrigin('https://prehraj.example/extra'), null)
  assert.equal(
    safeRedirectUri('https://prehraj.example/api/auth/callback'),
    'https://prehraj.example/api/auth/callback',
  )
  assert.equal(safeRedirectUri('https://prehraj.example/api/auth/callback?x=1'), null)
  assert.equal(safeRedirectUri('https://evil.example/steal'), null)
})

test('media hosts are Google only', () => {
  assert.equal(isAllowedMediaHost('www.googleapis.com'), true)
  assert.equal(isAllowedMediaHost('lh3.googleusercontent.com'), true)
  assert.equal(isAllowedMediaHost('evilgoogleapis.com'), false)
  assert.equal(isAllowedMediaHost('googleapis.com.evil.com'), false)
  assert.equal(isAllowedMediaHost('localhost'), false)
})

test('range and csrf guards', () => {
  assert.equal(safeRange('bytes=0-1'), 'bytes=0-1')
  assert.equal(safeRange('bytes=100-'), 'bytes=100-')
  assert.equal(safeRange('bytes=0-1,2-3'), null)
  assert.equal(safeRange('bytes=0-1\r\nX: y'), null)
  assert.equal(csrfBlock(new Request('https://app.example/api/auth/logout', { headers: { 'sec-fetch-site': 'same-origin' } })), null)
  assert.equal(csrfBlock(new Request('https://app.example/api/auth/logout', { headers: { 'sec-fetch-site': 'cross-site' } }))?.status, 403)
  assert.equal(csrfBlock(new Request('https://app.example/api/auth/logout'))?.status, 403)
  assert.equal(
    csrfBlock(new Request('https://app.example/api/auth/logout', { headers: { origin: 'https://app.example' } })),
    null,
  )
})

test('drive links only come from Drive file urls', () => {
  assert.equal(parseDriveFileId('https://drive.google.com/file/d/abcdefghij123456/view'), 'abcdefghij123456')
  assert.equal(parseDriveFileId('https://drive.google.com/open?id=abcdefghij123456'), 'abcdefghij123456')
  assert.equal(parseDriveFileId('https://docs.google.com/document/d/abcdefghij123456/edit'), null)
  assert.equal(parseDriveFileId('https://evil.com/file/d/abcdefghij123456/view'), null)
  assert.equal(parseDriveFileId('http://drive.google.com/file/d/abcdefghij123456/view'), null)
  assert.equal(parseDriveFileId('javascript:alert(1)'), null)
})

test('iphone playback classification and clock', () => {
  assert.deepEqual(classify('audio/mpeg'), { kind: 'audio', playable: true })
  assert.deepEqual(classify('video/mp4'), { kind: 'video', playable: true })
  assert.deepEqual(classify('video/webm'), { kind: 'video', playable: false })
  assert.deepEqual(classify('audio/flac'), { kind: 'audio', playable: false })
  assert.equal(formatTime(65), '1:05')
  assert.equal(formatTime(3661), '1:01:01')
})
