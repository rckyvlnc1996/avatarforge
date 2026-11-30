import { useState } from 'react';
import { href } from '../shared/router';
import { STARTER_TEMPLATES, type StarterTemplate } from './library';
import { SETS, type OutfitSet } from './sets';
import { SetCard, SetDetailSheet, TemplateCard, TemplateDetailSheet } from './TemplatesScreen';

/** A mix of types and styles for Home: first shirt, pants and T-shirt, then the next of each. */
export function recommended(list: StarterTemplate[], count = 6): StarterTemplate[] {
  const byType = ['shirt', 'pants', 'tshirt'].map((type) => list.filter((t) => t.clothingType === type && t.style !== 'illusion'));
  const out: StarterTemplate[] = [];
  for (let i = 0; out.length < count && byType.some((g) => g[i]); i++) {
    for (const g of byType) if (g[i] && out.length < count) out.push(g[i]!);
  }
  return out;
}

/** A couple of outfit sets for Home: exact shirt + pants pairs of different styles, illusions left out. */
export function recommendedSets(list: OutfitSet[], count = 2): OutfitSet[] {
  const out: OutfitSet[] = [];
  for (const set of list) {
    if (out.length >= count) break;
    if (set.exact && set.style !== 'illusion' && !out.some((x) => x.style === set.style)) out.push(set);
  }
  return out;
}

export function RecommendedTemplates() {
  const [open, setOpen] = useState<StarterTemplate | null>(null);
  const [openSet, setOpenSet] = useState<OutfitSet | null>(null);
  return (
    <section className="af-section" aria-labelledby="home-templates">
      <div className="af-section-head">
        <h2 id="home-templates">Recommended templates</h2>
        <a href={href('/templates')}>See all</a>
      </div>
      <div className="af-template-row">
        {recommended(STARTER_TEMPLATES).map((tpl) => (
          <TemplateCard key={tpl.id} tpl={tpl} onOpen={setOpen} />
        ))}
        {recommendedSets(SETS).map((set) => (
          <SetCard key={set.id} set={set} onOpen={setOpenSet} />
        ))}
      </div>
      <TemplateDetailSheet tpl={open} onClose={() => setOpen(null)} />
      <SetDetailSheet set={openSet} onClose={() => setOpenSet(null)} />
    </section>
  );
}
