import test from 'node:test';
import assert from 'node:assert/strict';
import { createR2PresignedPutUrl, isR2Configured } from './r2';

test('isR2Configured reflects presence of required R2 env vars', () => {
  const prev = {
    id: process.env.R2_ACCOUNT_ID,
    key: process.env.R2_ACCESS_KEY_ID,
    sec: process.env.R2_SECRET_ACCESS_KEY,
    bucket: process.env.R2_BUCKET_NAME,
  };

  delete process.env.R2_ACCOUNT_ID;
  assert.equal(isR2Configured(), false);

  process.env.R2_ACCOUNT_ID = 'test-account';
  process.env.R2_ACCESS_KEY_ID = 'test-key';
  process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
  process.env.R2_BUCKET_NAME = 'ruedalo-preview';
  assert.equal(isR2Configured(), true);

  Object.assign(process.env, {
    R2_ACCOUNT_ID: prev.id ?? '',
    R2_ACCESS_KEY_ID: prev.key ?? '',
    R2_SECRET_ACCESS_KEY: prev.sec ?? '',
    R2_BUCKET_NAME: prev.bucket ?? '',
  });
});

test('createR2PresignedPutUrl builds signed R2 URL with publicUrl', async () => {
  process.env.R2_ACCOUNT_ID = 'f0d91fdcc80b5c38d0372a64cbaa74e0';
  process.env.R2_ACCESS_KEY_ID = 'test-access-key';
  process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
  process.env.R2_BUCKET_NAME = 'ruedalo-preview';
  process.env.NEXT_PUBLIC_R2_PUBLIC_URL = 'https://cdn-preview.ruedalo.test';

  const result = await createR2PresignedPutUrl({
    objectKey: 'vehicles/demo/test.jpg',
    contentType: 'image/jpeg',
  });

  assert.equal(result.objectKey, 'vehicles/demo/test.jpg');
  assert.equal(result.publicUrl, 'https://cdn-preview.ruedalo.test/vehicles/demo/test.jpg');
  assert.ok(result.uploadUrl.includes('f0d91fdcc80b5c38d0372a64cbaa74e0.r2.cloudflarestorage.com'));
  assert.ok(result.uploadUrl.includes('X-Amz-Signature='));
});
