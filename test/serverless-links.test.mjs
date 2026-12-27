import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectLink } from '../tgcloud/lib/links.js';

test('recognizes supported platform URLs', () => {
  assert.equal(inspectLink('https://youtu.be/abc').platform, 'youtube');
  assert.equal(inspectLink('https://www.instagram.com/reel/abc/').platform, 'instagram');
  assert.equal(inspectLink('https://vm.tiktok.com/abc').platform, 'tiktok');
});

test('accepts ordinary public-looking HTTPS links as direct links', () => {
  assert.deepEqual(inspectLink('https://example.org/video.mp4'), {
    valid: true,
    platform: 'direct link'
  });
});

test('rejects malformed and non-web URLs', () => {
  assert.equal(inspectLink('not a url').valid, false);
  assert.equal(inspectLink('file:///etc/passwd').valid, false);
  assert.equal(inspectLink('http://localhost/a').valid, false);
});
