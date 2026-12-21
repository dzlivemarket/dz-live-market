# Account email security

The application supports SMTP-based account verification and password recovery without binding the project to a specific email vendor.

## Required environment variables

Set these on the server deployment (never in a browser bundle):

- `SMTP_HOST`: SMTP server hostname.
- `SMTP_PORT`: commonly `587` for STARTTLS or `465` for implicit TLS.
- `SMTP_SECURE`: `false` for port 587 (STARTTLS), `true` for port 465.
- `SMTP_USER`: SMTP login.
- `SMTP_PASSWORD`: SMTP password or provider-generated app password.
- `SMTP_FROM`: verified sender, e.g. `DZ LIVE MARKET <no-reply@your-domain.dz>`.
- `NEXT_PUBLIC_APP_URL`: canonical public HTTPS URL of the storefront. Email links are built from this value.

Do not deploy with empty SMTP values. Registration will create the account but return an email-delivery error if SMTP is unavailable; the customer can request a new verification message from the login screen after SMTP is configured.

## Customer flows

1. Registration creates a CUSTOMER account with `emailVerifiedAt = null`, stores only a SHA-256 hash of a random verification token, and sends a 24-hour link.
2. Login and existing sessions are denied until the email is verified.
3. Verification tokens are single-use. Successful verification sets `emailVerifiedAt` and creates a session.
4. The login screen can request a replacement verification email.
5. Password recovery returns the same accepted response for known and unknown addresses. Reset tokens are single-use and expire after one hour.
6. A successful password reset revokes every existing session for that user.

## Endpoints

- `POST /api/auth/resend-verification` with `{ "email": "..." }`
- `POST /api/auth/verify-email` with `{ "token": "..." }`
- `POST /api/auth/password/forgot` with `{ "email": "..." }`
- `POST /api/auth/password/reset` with `{ "token": "...", "password": "..." }`

The browser pages are `/verify-email`, `/forgot-password`, and `/reset-password`.

## Database update

Apply the updated Prisma schema before deploying the new application:

```bash
npx prisma db push
npx prisma generate
```

The schema adds `User.emailVerifiedAt`, `UserAuthToken`, and `AuthTokenPurpose`. Existing accounts have a null verification timestamp and must verify their email before the new authentication guard accepts their sessions. Initial administrator bootstrap also requires a verified account.

## Operational notes

- Use a real sender domain with SPF, DKIM, and DMARC configured by the email provider.
- Keep SMTP credentials in deployment secrets only.
- Configure the production site URL with HTTPS.
- The CI integration test uses a local in-memory SMTP protocol stub; it does not verify delivery to a real mailbox or provider reputation.
