import { useState } from 'react';
import { href } from '../shared/router';
import { STARTER_TEMPLATES, type StarterTemplate } from './library';
import { TemplateCard, TemplateDetailSheet } from './TemplatesScreen';

/** A mix of types and styles for Home: first shirt, pants and T-shirt, then the next of each. */
export function recommended(list: StarterTemplate[], count = 6): StarterTemplate[] {
  const byType = ['shirt', 'pants', 'tshirt'].map((type) => list.filter((t) => t.clothingType === type && t.style !== 'illusion'));
  const out: StarterTemplate[] = [];
  for (let i = 0; out.length < count && byType.some((g) => g[i]); i++) {
    for (const g of byType) if (g[i] && out.length < count) out.push(g[i]!);
  }
  return out;
}

export function RecommendedTemplates() {
  const [open, setOpen] = useState<StarterTemplate | null>(null);
  return (
    <section className="af-section" aria-labelledby="home-templates">
      <div className="row-between">
        <h2 id="home-templates" style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
          Recommended templates
        </h2>
        <a href={href('/templates')}>See all</a>
      </div>
      <div className="af-template-row" style={{ marginTop: 'var(--space-3)' }}>
        {recommended(STARTER_TEMPLATES).map((tpl) => (
          <TemplateCard key={tpl.id} tpl={tpl} onOpen={setOpen} />
        ))}
      </div>
      <TemplateDetailSheet tpl={open} onClose={() => setOpen(null)} />
    </section>
  );
}
