# Deployment

## Hosting: GitHub Pages (free)
`.github/workflows/deploy.yml` builds and deploys on every push to `main`.

One-time setup, all doable from the GitHub mobile site:
1. Create an **empty** repository named `avatarforge` on GitHub (no README, no licence).
2. Push this project: `git remote add origin https://github.com/<you>/avatarforge.git && git push -u origin main`.
3. Repository → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. The app is then served at `https://<you>.github.io/avatarforge/`.

If you rename the repository, change `BASE_PATH` in `deploy.yml` to `/<new-name>/`.

The workflow copies `index.html` to `404.html`. Routing is hash-based (`#/projects`), so deep links work anyway.

## CI
`.github/workflows/ci.yml` runs typecheck, lint, tests and a production build on pushes and pull requests.
Open the repository's **Actions** tab on your phone to see results.

## Supabase (accounts and cloud backup)
The live project is `qaxqgrrnlqtsvmqmtqnk`. Its URL and publishable key are in `deploy.yml` (public by design;
repository *variables* `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` override them). Without them the app runs in
**local mode**: everything except accounts, cloud backup and AI works.

Already done by the owner: Authentication → URL Configuration → Site URL `https://rckyvlnc1996.github.io/avatarforge/`
and Redirect URL `https://rckyvlnc1996.github.io/avatarforge/**`.

### Deploy the database and server functions (one-time setup, ~5 minutes on a phone)
Cloud backup needs the tables from `supabase/migrations/`. GitHub Actions applies them; it needs two **secrets**:
1. Create a Supabase access token: open https://supabase.com/dashboard/account/tokens → **Generate new token** →
   name it `github-actions` → copy it (it's shown once).
2. Open https://github.com/rckyvlnc1996/avatarforge/settings/secrets/actions → **New repository secret**:
   - Name `SUPABASE_ACCESS_TOKEN`, value: the token from step 1.
   - Name `SUPABASE_DB_PASSWORD`, value: the database password you saved when creating the project.
     (Forgot it? Reset it at https://supabase.com/dashboard/project/qaxqgrrnlqtsvmqmtqnk/database/settings, then use the new one.)
3. Open https://github.com/rckyvlnc1996/avatarforge/actions/workflows/supabase-migrate.yml → **Run workflow**.
   A green ✓ means the tables, policies, Storage bucket and the `ai-design` + `delete-account` functions are live.
After that, the workflow runs by itself whenever `supabase/migrations` or `supabase/functions` change on `main`.
Without the secrets it stops with a notice instead of failing. Never paste these secrets anywhere else.

### Database policy tests
`.github/workflows/db-tests.yml` starts a throwaway Supabase on GitHub's runner (Docker), applies the migrations and
runs `supabase/tests/*.sql` (pgTAP). It needs no secrets. Results are on the run's page.

### Email (before inviting other people)
Supabase's built-in email sender only delivers to members of your Supabase organization and a few emails per hour.
Before others sign up, connect a free SMTP provider: e.g. create a free Brevo or Resend account, then
Supabase → **Authentication → Emails → SMTP Settings** → enable custom SMTP and paste host, port, user and password.
No app change is needed.

### Sign in with Google (deferred by the owner)
Not enabled. Steps when wanted: Google Cloud project → OAuth consent screen (External) → OAuth client (Web) with
origin `https://rckyvlnc1996.github.io` and redirect `https://qaxqgrrnlqtsvmqmtqnk.supabase.co/auth/v1/callback` →
paste the client id/secret in Supabase → Authentication → Providers → Google; then add a "Continue with Google" button
(`signInWithOAuth({ provider: 'google' })`).

**Never** put the service-role/secret key, the access token, the database password or any AI provider key in GitHub
*variables*, `.env` files that are bundled, or frontend code. `npm run check:secrets` fails the build if one slips in.
AI keys (when AI is resumed) go into Supabase Edge Function secrets.

## Local development (phone)
```
npm install
npm run dev        # open the printed URL in Chrome
```
For local Supabase testing, copy `.env.example` to `.env.local` and fill in the two public values.
