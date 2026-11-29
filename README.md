# AvatarForge

Design Roblox classic clothing on your phone: create, edit with touch, preview, and export.
A mobile-first, installable Progressive Web App (React + TypeScript + Vite).

**Status:** in development. See [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md).

## Quick start (works on an Android phone with VSCodroid)
```
npm install
npm run dev      # open the printed URL in Chrome
npm run check    # typecheck + lint + tests + build
```

## Docs
- [Product specification](docs/PRODUCT_SPEC.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Implementation status](docs/IMPLEMENTATION_STATUS.md)
- [Deployment](docs/DEPLOYMENT.md) (GitHub Pages + optional Supabase)
- [Testing](docs/TESTING.md) · [Design system](docs/DESIGN_SYSTEM.md) · [Data storage](docs/DATABASE.md) · [API](docs/API.md)
- [CLAUDE.md](CLAUDE.md): rules for Claude working on this repository

## Notes
- No secrets in this repo. Only public Supabase values are used by the frontend; see `.env.example`.
- AvatarForge is not affiliated with Roblox. Its 3D preview is an approximation; Roblox controls publishing, fees and moderation.
