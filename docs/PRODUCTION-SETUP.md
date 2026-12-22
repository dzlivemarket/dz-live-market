# Production deployment checklist

This repository contains the application code and CI integration environment. It does not provision or own production infrastructure. Do not deploy real customer data until every required service below has been provisioned and verified.

## 1. Provision PostgreSQL

Use a managed PostgreSQL 16+ service with TLS, automated backups, point-in-time recovery where available, and a dedicated production database/user. Keep the database private where the host supports private networking.

Set the following server-side environment variable in the application hosting platform:

- `DATABASE_URL`: PostgreSQL connection string with TLS enabled (use the provider's pooled URL only if its pooling mode is compatible with Prisma's runtime adapter; otherwise use its direct connection URL).

Before the first production schema application:
1. Create an empty database and a restricted application user.
2. Take a provider snapshot/backup.
3. Review the Prisma schema change against the provider's database.
4. Run `npx prisma validate`, then `npx prisma db push` against the production database from a controlled operator environment.
5. Run `npm run db:seed` once to load the Algerian wilaya/municipality reference data.
6. Verify 69 wilayas and 1,541 municipalities.
7. Keep a tested backup and restore procedure.

**Migration warning:** the repository currently uses `prisma db push` and does not yet contain a reviewed Prisma migration history. Do not run schema changes automatically on every application boot or deploy. For later schema changes, take a backup, review the diff in staging, and apply the change in a controlled maintenance window. Establish and test a Prisma migration baseline before frequent production schema evolution.

## 2. Application hosting

Deploy the Next.js App Router application to a Node.js 22-compatible host. Configure:
- `NEXT_PUBLIC_APP_URL`: the canonical HTTPS public origin, without a trailing slash.
- `SESSION_SECRET`: a cryptographically random secret of at least 32 characters. Keep it stable between deployments and never expose it to browser code.
- `DATABASE_URL`: as described above.

Set the production domain and HTTPS before sending verification or password reset emails. Do not use localhost or preview deployment URLs for production email links.

## 3. Supabase product image storage

Create a Supabase project and a bucket named `product-images`. The application constructs public object URLs, so configure this bucket for public reads while keeping uploads/deletes restricted to the server service-role key.

Set server-side variables:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_STORAGE_BUCKET=product-images`

Never set the service-role key as a `NEXT_PUBLIC_*` variable, never commit it, and never paste it into issues or chat. Test upload, public retrieval, and deletion with a dedicated test product before launch.

## 4. LiveKit real-time video

Provision LiveKit Cloud or a production LiveKit server and set:
- `LIVEKIT_URL` (the provider's secure `wss://` URL)
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`

Configure a signed LiveKit webhook to:
`https://YOUR_DOMAIN/api/webhooks/livekit`

Enable at least `participant_joined`, `participant_left`, and `room_finished`. Use the same LiveKit API key/secret pair as the application. Test host publishing, viewer subscribe-only permissions, join/leave presence, room end, and cleanup against the real provider using non-customer test accounts.

## 5. SMTP email delivery

Set:
- `SMTP_HOST`
- `SMTP_PORT` (usually 587)
- `SMTP_SECURE=false` for STARTTLS on port 587, or `true` when the provider requires implicit TLS (commonly port 465)
- `SMTP_USER`
- `SMTP_PASSWORD`
- `SMTP_FROM` using a sender address verified with the email provider.

Verify SPF, DKIM, and DMARC for the sending domain. Test delivery, link domain, expiry, and single-use behavior for both verification and password reset. Never use a personal mailbox password when the provider supplies an SMTP-specific credential.

## 6. Protected maintenance schedule

The repository includes `.github/workflows/maintenance.yml`, which invokes the protected maintenance endpoint every 15 minutes. In GitHub repository settings, add these **Actions repository secrets**:
- `PRODUCTION_APP_URL`: the canonical HTTPS application URL.
- `CRON_SECRET`: the exact same strong random value configured as the application's server-side `CRON_SECRET`.

The workflow calls `POST /api/internal/maintenance/livekit` with a Bearer token. The endpoint also performs expired-session and old webhook-event cleanup. The job will fail until the app is deployed, both secrets are set, and LiveKit is configured. Verify the first manual workflow_dispatch run before relying on the schedule.

## 7. First administrator and launch checks

After the production database is ready and the first owner account has registered, run the one-time CLI from a trusted operator environment connected to the production database:

```bash
ADMIN_BOOTSTRAP_EMAIL="owner@example.com" npm run admin:bootstrap
```

Use the exact registered email. The script refuses to promote a user if an administrator already exists. Do not expose this command as a public API.

Before launch, verify:
- All required environment variables exist only in the hosting platform's encrypted environment settings.
- A real SMTP message is received and both links work.
- A product image uploads, is publicly readable, and can be deleted.
- A seller can publish a test stream; a viewer cannot publish; chat moderation works.
- Checkout, multi-seller orders, stock, delivery rates, seller notifications, and cancellation/refund invariants work with test accounts.
- Backups and restore have been tested.
- Error monitoring, uptime checks, rate limits, domain, HTTPS, privacy/terms, customer support, and operational ownership are in place.

## 8. CI versus production

GitHub Actions uses a disposable PostgreSQL service to validate schema, seed geography, type-check, build, and run integration tests. Passing CI does **not** mean the production database, SMTP, Supabase, LiveKit, webhook, domain, or maintenance secrets are connected. Run provider-backed smoke tests after provisioning each service. Never use CI credentials or test data as production credentials.
