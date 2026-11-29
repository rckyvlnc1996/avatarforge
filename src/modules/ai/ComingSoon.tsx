import { useState } from 'react';
import { BottomSheet, Button, CardButton } from '../shared/ui';

/**
 * Forge AI is paused by the owner (Milestone 6). The server-side pieces exist (supabase/functions/ai-design),
 * but nothing in the app sends prompts yet, so this only explains what is coming. No prompt box, no fake output.
 */
export function ForgeAiComingSoonSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Forge AI — coming soon">
      <p>
        You'll be able to describe changes like <em>“make the sleeves red”</em> and preview them before applying.
      </p>
      <p className="muted small">AI isn't available yet. Everything else in AvatarForge works without it.</p>
      <Button block onClick={onClose}>
        OK
      </Button>
    </BottomSheet>
  );
}

/** Home card that opens the coming-soon sheet. */
export function ForgeAiCard() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <CardButton className="af-list-card" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="af-list-icon" aria-hidden="true">
          ✨
        </span>
        <span className="af-list-text">
          <strong>
            Forge AI <span className="af-badge">Coming soon</span>
          </strong>
          <span className="muted small">Describe a change and preview it before applying.</span>
        </span>
      </CardButton>
      <ForgeAiComingSoonSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
