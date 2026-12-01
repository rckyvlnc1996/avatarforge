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

## 3D accessories (checked 2026-11-30)
Used by the 3D Accessory Studio (`src/modules/accessories/limits.ts` carries the same date). Re-check before relying on it.

### Rigid accessory specifications: https://create.roblox.com/docs/art/accessories/specifications
- "Rigid accessories must be a single mesh." "Rigid accessories can't exceed **4k triangles**."
- Geometry must be watertight (no exposed holes or backfaces); quads preferred, no faces with 5+ sides.
- Size limits are in studs, **centred on the attachment point** and measured relative to the attachment's orientation,
  and depend on the body scale. **Classic** body (about 4.75 studs tall; this is what AvatarForge's blocky avatar
  approximates), X × Y × Z:
  Hat 3 × 4 × 3 · Hair 3 × 5* × 3.5* · Face 3 × 2 × 2 · Neck 3 × 3 × 2 · Shoulder (NeckAttachment) 7 × 3 × 3 ·
  Shoulder (other) 3 × 3 × 3 · Front 3 × 3 × 3 · Back 10 × 7 × 4.5* · Waist 4 × 3.5* × 7.
  (*not centred: Classic hair 2 up / 3 down; Classic waist 1.5 up / 2 down; the hair and back depth offsets are only
  on the page, not copied here, so AvatarForge checks those as centred, which is the stricter reading for one side.)
  Normal (Rthro) and Slender tables are smaller and also on the page (e.g. Normal Hat 1.87 × 2.5 × 1.87).
  The hair generator (src/modules/accessories/hair.ts) keeps every vertex inside the Classic hair box above,
  measured from HairAttachment; hair checks use the Hair row and the same 4k-triangle limit.
- **Marketplace textures:** "Rigid accessory textures for Marketplace assets cannot exceed **2048x2048** resolution."
- **Attachment names** (must match the accessory type exactly): Hat `HatAttachment`; Hair `HairAttachment`;
  Back `BodyBackAttachment`; Waist `WaistFrontAttachment`, `WaistCenterAttachment`, `WaistBackAttachment`;
  Shoulder `RightShoulderAttachment`, `RightCollarAttachment`, `NeckAttachment`, `LeftCollarAttachment`,
  `LeftShoulderAttachment`; Face `FaceFrontAttachment`, `FaceCenterAttachment`; Neck `NeckAttachment`;
  Front `BodyFrontAttachment`. Shoulder attachments move with the arm; Collar ones don't.
- Hats and hair must sit on the visible surface of the head; floating attachments violate Marketplace policy.
  Importing attachment objects from third-party tools isn't supported for rigid accessories (so a GLB can't carry them;
  they're set up in Studio).
- Marketplace object settings: Material Plastic, Transparency 0, VertexColor 1,1,1, no extra objects (Scripts, Parts).
- **Not stated on the page:** file format, UV rules, exact positions of the attachments on a body.

### Texture specifications: https://create.roblox.com/docs/art/modeling/texture-specifications
- Separate texture uploads: .png, .jpg, .tga or .bmp. Roblox supports up to 4096×4096; the UV section says "up to
  1024×1024 pixel spaces for texture maps" without explaining how that relates. One UV set and one material per mesh.
- Recommended: 256×256 for a 5×5 stud object, 512×512 for 10×10, 1024×1024 for 20×20.

### 3D Importer: https://create.roblox.com/docs/art/modeling/3d-importer
- "You can import meshes in the .fbx, .obj, or .gltf format." The page also mentions that ".gltf and .glb files import
  with a different hierarchy than .fbx files". **GLB support is implied but not listed**, so AvatarForge says "starting
  point" and never "ready". Export guidance (https://create.roblox.com/docs/art/modeling/export-requirements) covers FBX only.
  AvatarForge therefore also offers a self-contained .gltf next to the GLB. Its export follows the rigid-accessory rules
  above: one closed mesh named "Handle" (the Accessory's part name), triangles only, colours in a texture (≤ 1024² here,
  limit 2048²), no vertex colours (Marketplace VertexColor is 1,1,1), and for glowing parts a greyscale emissive mask
  (EmissiveStrength 0–40 on the Marketplace). glTF's +Z forward is the avatar's front here; the importer's orientation
  handling isn't documented, so the export note says to turn it in Studio if needed.

### Publishing: https://create.roblox.com/docs/marketplace/publishing-to-marketplace
- Accessories must be an Accessory object (the Accessory Fitting Tool converts a Model); items go into a **moderation
  queue** before they can be put on sale, and updates are moderated too. Requirements and fees are on linked pages.
- Fees (https://create.roblox.com/docs/marketplace/marketplace-fees-and-commissions): upload fee **80 Robux** per
  submission, **500 Robux** for items with an emissive mask; publishing advance varies by type (amounts on the Creator
  Dashboard, not on the page). Government ID verification (own or linked parent) is required.

### Body-shape items (policy): https://create.roblox.com/docs/marketplace/marketplace-policy
- Bodies may only have 2 arms, 2 legs, 1 torso and a head, "and cannot have additional appendages". "Avatar bodies
  cannot include any accessories or clothing" — tails, wings, extra limbs etc. are sold separately as accessories.
- Not allowed: items "Obscuring the majority of the user's avatar", "Making a user's avatar disappear (completely or
  partially)", obscuring UI or other avatars; avatars "cannot have any invisible or non-rendering body parts"; bodies
  whose exaggerated size puts the focal point on breasts, pelvis or buttocks; take extra care "in or near the mouth or
  waist". Attachment points that float away from the visible head are a violation (headless exploits are removed).
- **Not stated:** any rule specifically about accessories that reshape how the body looks (e.g. "muscle" or
  "body-shape" accessories), or the words "imitate"/"misleading" for accessories. AvatarForge doesn't build body
  morphs in phase 1 and says so.

## Auras: glowing, body-surrounding accessories (checked 2026-11-30)
Used by the Aura category of the 3D Accessory Studio (`src/modules/accessories/aura.ts`). Re-check before relying on it.

### Size boxes: https://create.roblox.com/docs/art/accessories/specifications
- Classic body rows re-read with their offsets (X × Y × Z, studs): Back 10 × 7 × 4.5 (**depth not centred: 1.5 front,
  3 behind**) · Waist 4 × 3.5 (1.5 up, 2 down) × 7 · Hair 3 × 5 (2 up, 3 down) × 3.5 (**1.5 front, 2 behind**) ·
  Neck 3 × 3 × 2 · Shoulder on NeckAttachment 7 × 3 × 3 · other Shoulder 3 × 3 × 3 · Front 3 × 3 × 3 · Hat 3 × 4 × 3.
  The back and hair depth offsets are now copied into `attachments.ts` (they were checked as centred before).
- Attachment names unchanged (Back `BodyBackAttachment`; Waist `WaistFrontAttachment` / `WaistCenterAttachment` /
  `WaistBackAttachment`; Shoulder incl. `NeckAttachment`; Neck `NeckAttachment`). Auras use **BodyBackAttachment**
  (the biggest box), `WaistBackAttachment` / `WaistFrontAttachment` for low rings, and `NeckAttachment` for halos.
- The Accessory must not contain "extraneous objects, like Script or additional Part objects". The page **doesn't
  mention particles or animation**; a ParticleEmitter would be an extra object, so a Marketplace aura is a single
  static mesh. In-game particle auras are built inside an experience instead.

- Normal (Rthro) body rows, for comparison (same page): Back 9.86 × 8.59 × 4.87 (1.623 front, 3.246 behind) ·
  Shoulder on NeckAttachment 6.90 × 3.68 × 3.24 · Shoulder on Collar attachments 2.95 × 3.68 × 3.24 · Neck 2.95 × 3.68 ×
  2.16 · Waist 3.94 × 4.29 (1.842 up, 2.457 down) × 7.57 · Hat 1.87 × 2.5 × 1.87. These match the coordinator's brief.
  AvatarForge checks the Classic rows (its blocky avatar is Classic-sized). Mismatch to note: Classic Back is 10 wide but
  Normal Back is 9.86, so a Classic-sized item at the full width would be too wide on a Normal body.

### Emissive masks: https://create.roblox.com/docs/art/modeling/surface-appearance
- "You can use emissive masks on avatar items published to the Marketplace, not just objects inside experiences."
- A grayscale `EmissiveMaskContent` texture, tinted by `EmissiveTint`, scaled by `EmissiveStrength`; "Items published
  to the Marketplace must keep EmissiveStrength between 0 and 40 to pass validation."
- The mask's file format and resolution aren't given on that page (unknown here).

### Fee: https://create.roblox.com/docs/marketplace/marketplace-fees-and-commissions
- "Items that use an emissive mask require an upload fee of 500 Robux." (standard: 80). Uploading needs Roblox's
  creator requirements, including government ID verification (or a linked parent account). Upload fees are generally not
  refunded on rejection. The publishing advance for emissive items is on the Creator Dashboard pricing page, not the
  docs page (**unknown** here).

### Policy: https://create.roblox.com/docs/marketplace/marketplace-policy
- Not allowed: items that intentionally disrupt a game by "Obscuring the majority of the user's avatar", "Obscuring
  the user's in-game UI", "Obscuring other users' avatars or in-game view", "Making a user's avatar disappear
  (completely or partially)".
- **Not stated:** any numeric coverage threshold, a rule on oversized silhouettes beyond the size boxes, or anything
  about auras, particles or glowing items. AvatarForge's "Covers too much of the avatar" check is its own estimate
  (share of the avatar's front/back silhouette inside the aura's bounding box), not a Roblox number.

### How the phase 2 items use these rows (no new Roblox facts)
- Glasses, eye patch, earrings and bandana sit on `FaceFrontAttachment` (Classic Face box 3 × 2 × 2, centred): it
  reaches only 1 stud behind the face, so the eye patch strap ends behind the ears instead of circling the head.
- Ribbon tie, tie, chain and scarf use `NeckAttachment` (Neck 3 × 3 × 2); back sword, shield, guitar and quiver use
  `BodyBackAttachment` (Back, 1.5 front / 3 behind); hats, headphones, hood and orbit crown use `HatAttachment`; bows
  and hair clips use `HairAttachment` (Hair, 2 up / 3 down, 1.5 front / 2 behind).
- Every item is scaled to fit its row at any slider value (src/modules/accessories/items.ts, tested). Earrings have no
  ear attachment on Roblox, so they are a Face item here.

## Avatar bodies and body scales (checked 2026-12-01)
Used by the 3D preview's **Shape** sliders (`src/modules/avatar-preview/avatarScales.ts`) and the **Body Morph Studio**
(`src/modules/body/`). Re-check before relying on it.

### (a) Body scale settings players can set
- **Ranges** (Roblox's public avatar rules, https://avatar.roblox.com/v1/avatar-rules → `scales`): height **0.90–1.05**,
  width **0.70–1.00**, head **0.95–1.00**, proportion **0–1**, bodyType **0–1**, all in **0.01** steps. There is **no
  depth** slider in that list. Avatar types offered: R6 and R15.
- **Meaning** (https://create.roblox.com/docs/reference/engine/classes/HumanoidDescription): BodyTypeScale
  "determines the factor by which the shape of a Humanoid is interpolated from the standard R15 body shape (0) to a
  taller and more slender body type (1)"; ProportionScale "how wide (0) or narrow (1)", and has no effect when
  BodyTypeScale is 0; both clamp to 0–1. Height/Width/DepthScale also scale accessories not attached to the head;
  HeadScale scales the head and its accessories. The page gives **no ranges or defaults** for height/width/depth/head.
- **R15 only:** Roblox's "R15 Character Scaling" announcement (https://devforum.roblox.com/t/r15-character-scaling/30642,
  2016: "You are now able to dynamically scale R15 Characters", NumberValues BodyDepthScale, BodyHeightScale,
  BodyWidthScale, HeadScale) and DevForum answers (https://devforum.roblox.com/t/heightscale-doesnt-work-on-r6/1703267:
  "Height scale only works with r15 avatars"). **The Creator Docs don't state the R6 behaviour**; AvatarForge says "R6
  bodies don't scale" and treats every slider as ignored on R6.
- Experience settings (https://create.roblox.com/docs/studio/avatar-settings): games can force R6/R15 and limit body
  type, height, width, head and proportions; "classic style avatars are around 5 studs tall. More humanoid style
  proportions are around 6 to 6.5 studs." (used as the target for our Body Type approximation).
- **Not stated anywhere checked:** the exact mesh shapes behind Body Type/Proportions. AvatarForge's blocky preview only
  stretches boxes (depth follows width) and labels this as an approximation.

### (b) How classic clothing stretches
- https://create.roblox.com/docs/art/classic-clothing says nothing about scaled, R15 or Rthro bodies beyond "Many
  user-generated avatars on the Marketplace do not support 2D classic clothing" and "classic t-shirts display on the
  front torso of a blocky character". **Unknown / not documented.** AvatarForge keeps each template face on its body
  part and stretches it with the part (our assumption, stated in the UI as "Preview only").

### (c) Publishing custom bodies and heads
- Character body specifications (https://create.roblox.com/docs/art/characters/specifications): 15 meshes
  `Head_Geo`, `UpperTorso_Geo`, `LowerTorso_Geo`, `Left/RightUpperArm_Geo`, `…LowerArm_Geo`, `…Hand_Geo`,
  `Left/RightUpperLeg_Geo`, `…LowerLeg_Geo`, `…Foot_Geo`, capped and watertight; attachments (`_Att` suffix):
  Head FaceCenter, FaceFront, Hat, Hair · UpperTorso LeftCollar, RightCollar, Neck, BodyBack, BodyFront · LowerTorso
  Root (at 0,0,0), WaistFront, WaistBack, WaistCenter · RightUpperArm RightShoulder · RightHand RightGrip · LeftUpperArm
  LeftShoulder · LeftHand LeftGrip · RightFoot RightFoot · LeftFoot LeftFoot (19 in all). Outer cages
  `<Part>_OuterCage` (bodies need only an outer cage; don't change cage vertices/UVs). Triangle limits: DynamicHead
  4000, Torso 1750, each arm/leg 1248, total 10,742. Textures ≤ 2048×2048 for the Marketplace. Per-part bounding boxes
  (studs, W/L/D): Head 0.5–3.0 each, Arm and Leg 0.15/0.5/0.15 – 2.0/4.5/2.0, Torso 0.4/0.65/0.4 – 4.0/4.0/4.0, whole
  body 1.0/4.0/0.5 – 8.0/10.0/4.0. Rig: LowerTorso and Root at 0,0,0, ≤ 4 bone influences, I/A/T-pose; up to 37
  optional bones for advanced R15. Plastic, Transparency 0, VertexColor 1,1,1, no extra objects.
- Overview (https://create.roblox.com/docs/art/characters): bodies combine meshes, textures, a rig (≥ 16 bones),
  face animation (FaceControls), cages (WrapTarget) and attachments, exported together as .fbx or .gltf and converted
  with Studio's **Avatar Setup** tool.
- Publishing (https://create.roblox.com/docs/marketplace/publish-to-marketplace): "For bodies and heads, the item must
  be a Model"; bundles "can't be updated after upload"; items go to a moderation queue before going on sale.
- Eligibility and fees (https://create.roblox.com/docs/marketplace/marketplace-policy,
  https://create.roblox.com/docs/marketplace/marketplace-fees-and-commissions): ID verification (or linked parent
  account) to upload; 2-step verification, a 10–2500 Robux publishing advance and Roblox Plus or Premium 1000/2200 to
  publish and stay on sale; standard upload fee 80 Robux per submission (bodies and heads included). **Not stated:**
  the publishing advance for bodies/heads/bundles (only in the Creator Dashboard pricing calculator).

### (d) Marketplace policy on body-altering items (https://create.roblox.com/docs/marketplace/marketplace-policy)
- A body has only one head, torso, two arms and two legs, "and cannot have additional appendages"; "Avatar bodies cannot
  include any accessories or clothing". Heads must be dynamic with the required FACS controls, eyes and a mouth.
- No invisible or non-rendering parts; no exaggerated focal point on breasts, pelvis or buttocks; modesty layers rules
  (opaque, different colour from the skin, both torso layers if the character resembles a minor).
- Small heads must have matching attachment points, or the item can be removed as a headless exploit. Items may not
  obscure most of the avatar or make it disappear.
- **Not stated:** any specific rule for accessories that only reshape how the body looks.

### What AvatarForge does with this
- 3D preview **Shape**: the five sliders with exactly the ranges above, presets inside them, "ignored on R6".
- **Body Morph Studio** makes *game characters*, never Marketplace bodies: part slider limits use the per-part boxes
  above; the GLB has 15 meshes named like the R15 parts (without `_Geo`), no rig, cages, attachments or Humanoid, and
  the export sheet lists what Studio still needs. Add-ons (ears, tail) aren't in the body file (bodies can't include
  accessories).
