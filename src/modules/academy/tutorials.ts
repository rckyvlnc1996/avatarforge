import type { Tutorial } from './engine';

/**
 * Forge Academy tutorials (spec Module 12): short, hands-on, no videos. Every step finishes when the user does the
 * real thing in the real app. Targets are `data-tour` attributes on actual controls.
 */
export const TUTORIALS: Tutorial[] = [
  {
    id: 'first-shirt',
    title: 'Your first shirt',
    summary: 'Make a Shirt, colour the front, add something, and see it on the 3D avatar.',
    icon: '🧥',
    minutes: 3,
    steps: [
      { id: 'open-create', title: 'Open Create', body: 'Tap Create at the bottom of the screen.', target: ['nav-create'], trigger: { route: '/create' } },
      {
        id: 'pick-shirt',
        title: 'Pick Classic Shirt',
        body: 'Tap Classic Shirt, keep or change the name, then tap Create.',
        target: ['create-shirt'],
        hint: 'Go to Create to find Classic Shirt.',
        trigger: { event: 'project-created', when: (e) => e.type === 'project-created' && e.clothingType === 'shirt' },
      },
      {
        id: 'fill-front',
        title: 'Colour the front',
        body: 'Tap Fill, choose a colour in the bar above the tools, then tap the big FRONT square.',
        target: ['tool-fill'],
        hint: 'Open your shirt in the editor to continue.',
        trigger: { event: 'layer-added' },
      },
      {
        id: 'add-something',
        title: 'Add something',
        body: 'Tap + Add and add text, a pattern or a picture. You can move it with the Move tool.',
        target: ['editor-add'],
        trigger: { event: 'layer-added' },
      },
      {
        id: 'see-3d',
        title: 'See it on the avatar',
        body: 'Tap 3D at the top to check the front and back. Drag to turn the avatar.',
        target: ['editor-3d'],
        trigger: { event: 'preview-opened' },
      },
    ],
  },
  {
    id: 'first-pants',
    title: 'Your first pants',
    summary: 'Make Pants, colour a leg and check the fit in 3D.',
    icon: '👖',
    minutes: 3,
    steps: [
      { id: 'open-create', title: 'Open Create', body: 'Tap Create at the bottom of the screen.', target: ['nav-create'], trigger: { route: '/create' } },
      {
        id: 'pick-pants',
        title: 'Pick Classic Pants',
        body: 'Tap Classic Pants, then tap Create.',
        target: ['create-pants'],
        hint: 'Go to Create to find Classic Pants.',
        trigger: { event: 'project-created', when: (e) => e.type === 'project-created' && e.clothingType === 'pants' },
      },
      {
        id: 'fill-leg',
        title: 'Colour a leg',
        body: 'Tap Fill, then tap one of the tall leg squares at the bottom. Each square is one side of a leg.',
        target: ['tool-fill'],
        hint: 'Open your pants in the editor to continue.',
        trigger: { event: 'layer-added' },
      },
      {
        id: 'see-3d',
        title: 'Check the fit',
        body: 'Tap 3D and turn the avatar to see each side of the legs.',
        target: ['editor-3d'],
        trigger: { event: 'preview-opened' },
      },
    ],
  },
  {
    id: 'matching-outfit',
    title: 'A matching outfit',
    summary: 'Turn one design into a set: matching pants in the same colours, worn together.',
    icon: '👕',
    minutes: 2,
    steps: [
      { id: 'open-projects', title: 'Open Projects', body: 'Tap Projects at the bottom.', target: ['nav-projects'], trigger: { route: '/projects' } },
      {
        id: 'open-product',
        title: 'Open a design’s Product page',
        body: 'Tap ⋯ on a design (or open its details), then tap “Product page”.',
        target: ['project-product'],
        hint: 'In Projects, tap ⋯ on a design to find “Product page”.',
        trigger: { event: 'product-opened' },
      },
      {
        id: 'make-matching',
        title: 'Create the matching piece',
        body: 'Tap “Create matching pants” (or shirt). It uses the same colours and style.',
        target: ['product-matching'],
        trigger: { event: 'matching-created' },
      },
      {
        id: 'wear',
        title: 'Wear them together',
        body: 'Tap “Wear together” to see the whole outfit on the 3D avatar.',
        target: ['product-wear'],
        trigger: { event: 'preview-opened', when: (e) => e.type === 'preview-opened' && e.paired },
      },
    ],
  },
  {
    id: 'layers',
    title: 'Layers',
    summary: 'Every colour, shape and picture is its own layer. Hide, reorder and undo safely.',
    icon: '📚',
    minutes: 2,
    steps: [
      {
        id: 'open-design',
        title: 'Open a design',
        body: 'Open any design in the editor (Projects → tap a design).',
        target: ['nav-projects'],
        trigger: { event: 'editor-opened' },
      },
      {
        id: 'open-layers',
        title: 'Open Layers',
        body: 'Tap Layers. In Guided mode it’s in the ⋯ menu.',
        target: ['editor-layers', 'editor-menu'],
        trigger: { event: 'layers-opened' },
      },
      { id: 'hide', title: 'Hide a layer', body: 'In the list, tap the eye button on a layer to hide it.', trigger: { event: 'layer-hidden' } },
      { id: 'move', title: 'Move a layer', body: 'Use the up or down arrow to put a layer in front of or behind another.', trigger: { event: 'layer-moved' } },
      { id: 'undo', title: 'Undo', body: 'Close the list and tap ↶ to undo. Nothing is lost: redo brings it back.', target: ['editor-undo'], trigger: { event: 'undo' } },
    ],
  },
  {
    id: 'export',
    title: 'Export for Roblox',
    summary: 'Check a design and save the PNG file Roblox needs.',
    icon: '📤',
    minutes: 2,
    steps: [
      {
        id: 'open-export',
        title: 'Open Export & publish',
        body: 'From Home, tap “Export & publish”. (In the editor it’s ⋯ → Export PNG.)',
        target: ['home-export', 'editor-export', 'nav-home'],
        trigger: { route: '/export' },
      },
      { id: 'pick', title: 'Pick a design', body: 'Tap the design you want to export.', trigger: { route: '/export/' } },
      {
        id: 'create',
        title: 'Create the PNG',
        body: 'Read the checks, then tap “Create PNG file”. AvatarForge checks the file before saying it’s ready.',
        target: ['export-create'],
        trigger: { event: 'export-created' },
      },
      { id: 'save', title: 'Save it', body: 'Tap “Save to phone” (or Share). You’ll upload this file on Roblox.', target: ['export-save'], trigger: { event: 'export-saved' } },
    ],
  },
  {
    id: 'first-upload',
    title: 'Your first upload',
    summary: 'Prepare the name and checklist, then upload on Roblox yourself.',
    icon: '🚀',
    minutes: 4,
    steps: [
      {
        id: 'open-assistant',
        title: 'Open the Publishing Assistant',
        body: 'On a design’s project page, tap “Publish on Roblox”.',
        target: ['project-publish'],
        hint: 'Open a project from Projects to find “Publish on Roblox”.',
        trigger: { event: 'publish-opened' },
      },
      { id: 'name', title: 'Give it a name', body: 'Type the item’s name as it should appear on Roblox.', target: ['publish-listing'], trigger: { event: 'listing-edited' } },
      { id: 'checklist', title: 'Tick off a step', body: 'Go through the checklist and tick what you’ve done.', target: ['publish-checklist'], trigger: { event: 'checklist-ticked' } },
      {
        id: 'dashboard',
        title: 'Open Creator Dashboard',
        body: 'Tap “Open Roblox Creator Dashboard” and upload your PNG there. Roblox handles the fee and moderation; AvatarForge never uploads for you.',
        target: ['publish-dashboard'],
        trigger: { event: 'dashboard-opened' },
      },
    ],
  },
  {
    id: 'ai',
    title: 'Forge AI assistant',
    summary: 'Describe a change and preview it before applying.',
    icon: '✨',
    minutes: 2,
    locked: 'Coming soon — the AI assistant isn’t available yet.',
    steps: [],
  },
];

export function getTutorial(id: string): Tutorial | undefined {
  return TUTORIALS.find((t) => t.id === id);
}
