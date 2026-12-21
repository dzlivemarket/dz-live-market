import assert from 'node:assert/strict';
import { deleteProductImageObject, uploadProductImage } from '../src/lib/product-image-storage';

const storageUrl = 'https://storage.example.test';
const bucket = 'product-images';
process.env.SUPABASE_URL = storageUrl;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'ci-storage-service-role-key';
process.env.SUPABASE_STORAGE_BUCKET = bucket;

const originalFetch = globalThis.fetch;
const requests: Array<{ url: string; method: string; body?: BodyInit | null }> = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  requests.push({
    url: String(input),
    method: init?.method || 'GET',
    body: init?.body,
  });
  return new Response(null, { status: 200 });
}) as typeof fetch;

async function main() {
  try {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const png = new File([pngBytes], 'product.png', { type: 'image/png' });
    const stored = await uploadProductImage('product-ci-123', png);
    assert.ok(stored.url.startsWith(
      `${storageUrl}/storage/v1/object/public/${bucket}/products/product-ci-123/`,
    ));
    assert.match(stored.url, /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]png$/);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, 'POST');
    assert.match(requests[0].url, /\/storage\/v1\/object\/product-images\/products\/product-ci-123\//);

    const beforeDelete = requests.length;
    assert.equal(await deleteProductImageObject(stored.url), true);
    assert.equal(requests.length, beforeDelete + 1);
    assert.equal(requests[requests.length - 1]?.method, 'DELETE');
    const deleteBody = JSON.parse(String(requests[requests.length - 1]?.body)) as { prefixes: string[] };
    assert.equal(deleteBody.prefixes.length, 1);
    assert.match(deleteBody.prefixes[0], /^products\/product-ci-123\/[0-9a-f-]{36}\.png$/);

    const beforeRejected = requests.length;
    assert.equal(await deleteProductImageObject('https://attacker.example/anything.png'), false);
    assert.equal(
      await deleteProductImageObject(
        `${storageUrl}/storage/v1/object/public/${bucket}/private/other-object.png`,
      ),
      false,
    );
    assert.equal(requests.length, beforeRejected, 'Rejected paths must never call storage DELETE.');

    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'bad.svg', { type: 'image/svg+xml' });
    await assert.rejects(() => uploadProductImage('product-ci-123', svg), /IMAGE_FORMAT_INVALID/);
    assert.equal(requests.length, beforeRejected, 'Unsupported formats must not be uploaded.');

    console.log('Product image storage tests passed: PNG upload, generated object deletion, URL/path validation, and SVG rejection.');
  } finally {
    globalThis.fetch = originalFetch;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
