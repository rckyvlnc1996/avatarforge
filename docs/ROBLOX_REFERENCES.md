# Roblox references (checked 2026-11-29)

Roblox changes its requirements, fees and APIs. Re-check these pages before relying on them, then update
`src/modules/publishing/robloxFacts.ts` (it carries the same date) and this file.
"Not stated" means the page didn't say. AvatarForge doesn't guess those values.

## Classic clothing: https://create.roblox.com/docs/art/classic-clothing
- **Upload is done in a web browser** through the Creator Dashboard (https://create.roblox.com/dashboard/creations):
  Avatar Items → **Classics** tab → drag the image in or **Upload Asset** → set **Asset Type** to T-Shirt, Shirt or
  Pants → fill **Name** and **Description** → **Upload**. Studio is for testing, not uploading.
- **Upload fee:** "80 Robux per submission" (links to the fees page below).
- **Moderation status:** Creator Dashboard → Avatar Items → Classics → the asset's Configure page.
- **Price:** set under Manage ("Set a price").
- Templates: Shirts/Pants use the official template (see `src/modules/templates/geometry.ts`, verified separately);
  a T-shirt is "a square image, such as 512x512". Export as .png or .jpg.
- **Not stated:** name/description length limits, tags/keywords, file size limit.

## Creator requirements and policy: https://create.roblox.com/docs/marketplace/marketplace-policy
- Uploading (Studio or Creator Dashboard) requires **government ID verification or a linked parental account**, plus an
  upload fee (the page gives a range of 80–500 Robux across item types).
- Publishing to the Marketplace additionally requires 2-step verification, a publishing advance (range given: 10–2500
  Robux), and **Roblox Plus or Premium 1000/2200** for the creator or group owner. Keeping items on sale needs the
  membership too.
- Items that break the guidelines can be moderated and removed.
- **Not stated:** name/description rules or length limits.
- Whether the publishing-advance and membership rules apply to *classic* clothing in the same way isn't spelled out on
  the classic clothing page. AvatarForge points users to the official pages and doesn't claim specifics.

## Fees and commissions: https://create.roblox.com/docs/marketplace/marketplace-fees-and-commissions
- General avatar asset upload fee: 80 Robux per submission (other amounts for emissive masks/backgrounds). Upload fees
  are generally not refunded if an item is rejected.
- Marketplace creator base share 30% (with progressive revenue share above the price floor). The page doesn't cover
  classic clothing specifically.
- **Not stated for classic clothing:** minimum price, publishing advance.

## Open Cloud Assets API: https://create.roblox.com/docs/cloud/guides/usage-assets
- Upload-supported asset types: Animation, Audio, Decal, Image, Mesh (Roblox-only content), Model (becomes a package),
  Video.
- **Classic Shirts, Pants and T-shirts are not listed**, so AvatarForge doesn't upload clothing by API. Users upload
  through the Creator Dashboard themselves.
- Authorization: API keys (first-party use; `x-api-key` header) or **OAuth 2.0** with `asset:read` / `asset:write`
  scopes (Beta). See `docs/ARCHITECTURE.md` → Roblox authorization (future) for how AvatarForge would do this safely.

## Rules AvatarForge follows regardless
- Never ask for or store a Roblox password or `.ROBLOSECURITY` cookie.
- Never claim an item was uploaded, approved or published. Those statuses are set by the user.
- AvatarForge receives nothing from users' Roblox sales.
