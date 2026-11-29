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

## Supabase (optional until accounts / cloud sync are wanted)
Without these values the app runs in **local mode**: everything except accounts, cloud sync and AI works.

1. Create a free project at supabase.com.
2. Project Settings → API: copy the **Project URL** and the **anon public** key.
3. GitHub repo → Settings → Secrets and variables → Actions → **Variables** tab → add
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. These are public values; Row Level Security protects data.
4. Supabase → Authentication → URL Configuration: set **Site URL** to your Pages URL and add it to Redirect URLs
   (needed for email verification and password reset links).
5. Re-run the deploy workflow.

**Never** put the `service_role` key or any AI provider key in GitHub variables, `.env` files that are bundled, or
frontend code. Those go into Supabase Edge Function secrets (`supabase secrets set NAME=value`) once server functions
exist (Milestones 6 and 10).

## Local development (phone)
```
npm install
npm run dev        # open the printed URL in Chrome
```
For local Supabase testing, copy `.env.example` to `.env.local` and fill in the two public values.
