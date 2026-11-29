/**
 * Roblox facts shown in the Publishing Assistant. Roblox changes these, so every value carries the date it was checked
 * and a link to the official page. Re-check them (see docs/ROBLOX_REFERENCES.md) before relying on them.
 * Never present these as permanent; the UI always says "currently" and links to the source.
 */
export const ROBLOX_FACTS = {
  verifiedOn: '2026-11-29',
  creatorDashboardUrl: 'https://create.roblox.com/dashboard/creations',
  classicClothingDocsUrl: 'https://create.roblox.com/docs/art/classic-clothing',
  creatorRequirementsUrl: 'https://create.roblox.com/docs/marketplace/marketplace-policy#creator-requirements',
  feesUrl: 'https://create.roblox.com/docs/marketplace/marketplace-fees-and-commissions#upload-fees',
  openCloudAssetsUrl: 'https://create.roblox.com/docs/cloud/guides/usage-assets',
  /** Wording from the classic clothing page on the verified date. */
  uploadFee: '80 Robux per submission',
  /** Where classic clothing is uploaded, per the classic clothing page. */
  uploadPath: 'Creator Dashboard → Avatar Items → Classics → Upload Asset',
  /** Asset types the Open Cloud Assets API lists for upload on the verified date. Classic clothing isn't among them. */
  openCloudUploadTypes: ['Animation', 'Audio', 'Decal', 'Image', 'Mesh', 'Model', 'Video'],
} as const;
