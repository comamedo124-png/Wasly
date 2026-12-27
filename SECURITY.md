# Security status — Wasly

## Current status: development only

The initial MVP contains demo credentials in browser JavaScript:
- Admin PIN: `1234`
- Courier PIN: `0000`

These values are public to every visitor and are not authentication. Do not use this build for real orders, customer personal data, courier operations, payments, or production administration.

## Required before production

1. Replace browser-side PIN checks with Supabase Auth identities and server-verified roles.
2. Enforce admin, courier, merchant, and customer permissions with database Row Level Security (RLS).
3. Move privileged writes and order assignment to trusted server-side functions; never ship a service-role key to the browser.
4. Validate prices, discounts, delivery fees, order status transitions, and courier assignment on the server.
5. Store prescriptions in a private bucket with short-lived signed URLs and explicit access policies.
6. Add rate limits, audit events, input validation, and abuse monitoring.
7. Remove demo credentials and all local-demo fallbacks from production builds.
8. Verify realtime subscriptions expose only rows the signed-in user is allowed to see.

## Safe deployment policy

The Vercel project is linked to GitHub with production branch `main`. Develop and validate changes on `develop`; do not merge to `main` or promote a production deployment until the checklist above is complete and tested.

No database migration is run automatically by this repository.
