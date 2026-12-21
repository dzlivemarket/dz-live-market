# Product image storage

Product image uploads use Supabase Storage through the server-side service-role API.
The service-role key must never be placed in a `NEXT_PUBLIC_*` variable or sent to
the browser.

## Supabase setup

1. Create a Supabase project.
2. In Storage, create a bucket named `product-images`.
3. Set the bucket to **public** so storefront product image URLs can be displayed
   without exposing the service-role key.
4. Add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and
   `SUPABASE_STORAGE_BUCKET=product-images` to the server environment.
5. Keep the service-role key only in server-side environment secrets.

The API accepts multipart form data with a `file` field and optional `altFr` /
`altAr` fields at:

`POST /api/seller/products/:productId/images`

Allowed formats are JPEG, PNG, WebP, and GIF. The server checks file signatures,
not just the browser-provided MIME type, and enforces a 5 MiB per-image limit and
eight images per product. SVG and arbitrary files are rejected.

The seller dashboard displays the product images and provides a delete control for each image.

The repository test `npm run test:product-image-storage` exercises PNG upload, generated object deletion,
rejection of external or non-generated storage paths, and SVG rejection. CI runs this test after the
order integrity test.

Deletion removes the database image record and then attempts to remove the object
from Storage. If Storage is temporarily unavailable, the API reports
`storageDeleted: false`; the database record is still removed, so an orphaned
object may require later cleanup.

This integration requires real Supabase project credentials and a configured bucket.
It is not operational in a deployment until those secrets and bucket exist.
