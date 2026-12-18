# Homebase bank connections

## Enable a private test

1. [Create a Plaid developer account](https://dashboard.plaid.com/signup). Use Sandbox while testing. Only request Transactions. Homebase does not initiate payments.
2. For a separate database, apply the plaid_connections migration once. The Homebase live project already has this table. Use the UUID from Authentication → Users in the matching Supabase project.
3. Add these server variables to the ignored web/.env.local file. Never prefix them with NEXT_PUBLIC_, commit them, or paste keys into chat.

| Variable | Local value |
| --- | --- |
| PLAID_ENV | sandbox |
| PLAID_CLIENT_ID | Client ID from the Plaid dashboard |
| PLAID_SECRET | Sandbox secret |
| PLAID_TOKEN_KEY | 64 hex characters generated privately with openssl rand -hex 32 |
| PLAID_ALLOWED_USER_IDS | Your Supabase user UUID, or comma-separated UUIDs |

Keep the encryption key in a private password manager. A lost or changed key makes saved connections inaccessible. Use a distinct key for each environment. Leave PLAID_REDIRECT_URI unset for local non-OAuth tests.

4. Restart the dev server. Sign in as the allowed user, then open Finances → Connect bank. Use a [Sandbox institution and test credentials](https://plaid.com/docs/sandbox/test-credentials/). Refresh once transaction preparation finishes. Verify balances, reload the page, then disconnect and check that the institution disappears. Check that another user cannot see it.

## Enable real connections

Check [Trial eligibility and limits](https://support.plaid.com/hc/en-us/articles/39994173227159-What-is-the-Plaid-Trial-plan) before agreeing to terms. Register https://tools.ethanbonsall.com/finances exactly in the [Plaid redirect URI settings](https://plaid.com/docs/link/oauth/). Complete any institution onboarding shown in the dashboard.

Set the server variables in Vercel for Production only. Use production for PLAID_ENV, the production secret, a fresh private token key and the production user UUID. Add PLAID_REDIRECT_URI set to https://tools.ethanbonsall.com/finances. Deploy and sign in on that exact domain. Missing configuration disables linking.

Open Connect bank separately for Members 1st Federal Credit Union (verify Pennsylvania), Capital One and PNC Bank. Check the institution and selected accounts before authorizing each connection in Link. If a bank or product is unavailable, use manual tracking. Select all desired accounts for each login together. Homebase currently supports one connection per institution per user. Disconnect before deleting a Homebase account or retiring a key so Plaid receives the removal request.

## Data boundaries

- Homebase saves an encrypted access token and institution identity, plus the row ID, user ID, environment and creation time. The OAuth return uses a short-lived encrypted HttpOnly cookie. The browser receives a temporary Link token. Never log request bodies or cookies.
- Home and Finance share an in-memory query. While visible with linked banks, it checks Plaid every 15 minutes, every minute while preparing, and on stale focus. Refresh reads Plaid's latest available data. It does not force a bank refresh.
- Finance pages through up to 92 calendar days of available bank history. Older links can have less history. USD balances feed the forecast. Cashflow and spending use posted USD activity and exclude identified card payments and transfers. Manual recurring rules affect forecasts only.
- For Apple Card, [export a CSV statement](https://support.apple.com/en-us/102284). Review before importing. The existing Apple Card flow saves confirmed entries in Supabase and uses the chosen starting balance date. Plaid activity is never written to that ledger.
