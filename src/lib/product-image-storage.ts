import { randomUUID } from 'node:crypto';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type ImageFormat = { mime: string; extension: string };

function getStorageConfig() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'product-images';
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for image storage.');
  }
  return { url, key, bucket };
}

function detectImageFormat(bytes: Buffer): ImageFormat | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { mime: 'image/png', extension: 'png' };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', extension: 'jpg' };
  }
  if (
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mime: 'image/webp', extension: 'webp' };
  }
  if (
    bytes.length >= 6 &&
    (bytes.toString('ascii', 0, 6) === 'GIF87a' || bytes.toString('ascii', 0, 6) === 'GIF89a')
  ) {
    return { mime: 'image/gif', extension: 'gif' };
  }
  return null;
}

function objectPathFromPublicUrl(imageUrl: string, config = getStorageConfig()) {
  const prefix = `${config.url}/storage/v1/object/public/${config.bucket}/`;
  if (!imageUrl.startsWith(prefix)) return null;
  const rawPath = imageUrl.slice(prefix.length);
  try {
    const parts = rawPath.split('/').map((part) => decodeURIComponent(part));
    // Only delete objects created by uploadProductImage. This prevents legacy or
    // tampered database URLs from targeting unrelated bucket objects.
    if (
      parts.length !== 3 ||
      parts[0] !== 'products' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(parts[1]) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.(?:jpg|png|webp|gif)$/.test(parts[2])
    ) return null;
    return parts.join('/');
  } catch {
    return null;
  }
}

export async function uploadProductImage(productId: string, file: File) {
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    throw new Error('IMAGE_SIZE_INVALID');
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const format = detectImageFormat(bytes);
  if (!format) throw new Error('IMAGE_FORMAT_INVALID');

  const config = getStorageConfig();
  const objectPath = `products/${productId}/${randomUUID()}.${format.extension}`;
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(
    `${config.url}/storage/v1/object/${encodeURIComponent(config.bucket)}/${encodedPath}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.key}`,
        apikey: config.key,
        'Content-Type': format.mime,
        'Cache-Control': '31536000',
        'x-upsert': 'false',
      },
      body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      cache: 'no-store',
    },
  );

  if (!response.ok) {
    // Do not return provider response bodies because they may contain infrastructure details.
    throw new Error('IMAGE_STORAGE_FAILED');
  }

  return {
    url: `${config.url}/storage/v1/object/public/${config.bucket}/${encodedPath}`,
    mime: format.mime,
    size: bytes.length,
  };
}

export async function deleteProductImageObject(imageUrl: string) {
  const config = getStorageConfig();
  const objectPath = objectPathFromPublicUrl(imageUrl, config);
  if (!objectPath) return false;

  const response = await fetch(
    `${config.url}/storage/v1/object/${encodeURIComponent(config.bucket)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${config.key}`,
        apikey: config.key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes: [objectPath] }),
      cache: 'no-store',
    },
  );

  return response.ok;
}

export const PRODUCT_IMAGE_MAX_BYTES = MAX_IMAGE_BYTES;
