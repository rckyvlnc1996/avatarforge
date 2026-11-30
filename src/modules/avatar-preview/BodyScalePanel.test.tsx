import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createPart } from '../accessories/parts';
import { emptyAccessory } from '../core/schema';
import { wearAccessory } from './accessoryObject';
import { DEFAULT_SCALES, dimsForScales } from './avatarScales';
import { BodyScalePanel } from './BodyScalePanel';
import { attachmentPoints, DEFAULT_DIMS } from './rig';

describe('BodyScalePanel', () => {
  it('says R6 ignores the sliders and disables them', () => {
    const onUseR15 = vi.fn();
    render(<BodyScalePanel rig="R6" scales={DEFAULT_SCALES} onChange={() => {}} onUseR15={onUseR15} />);
    expect(screen.getByRole('note').textContent).toMatch(/ignore Height, Width, Head, Proportions and Body Type/);
    for (const s of screen.getAllByRole('slider')) expect((s as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Switch to R15' }));
    expect(onUseR15).toHaveBeenCalled();
  });

  it('R15 sliders use the verified ranges and presets apply', () => {
    const onChange = vi.fn();
    render(<BodyScalePanel rig="R15" scales={DEFAULT_SCALES} onChange={onChange} onUseR15={() => {}} />);
    const height = screen.getByRole('slider', { name: /Height/ }) as HTMLInputElement;
    expect([height.min, height.max, height.step]).toEqual(['0.9', '1.05', '0.01']);
    const width = screen.getByRole('slider', { name: /Width/ }) as HTMLInputElement;
    expect([width.min, width.max]).toEqual(['0.7', '1']);
    fireEvent.change(width, { target: { value: '0.75' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SCALES, width: 0.75 });
    fireEvent.click(screen.getByRole('button', { name: 'Slim' }));
    expect(onChange.mock.lastCall?.[0].width).toBe(0.7);
    expect(screen.getByRole('button', { name: 'Default' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('worn accessories', () => {
  it('sit on their attachment and follow it when the body scales', () => {
    const design = emptyAccessory('HatAttachment');
    design.parts.push(createPart('cap'));
    const worn = wearAccessory(design)!;
    expect(worn).not.toBeNull();
    worn.fit(DEFAULT_DIMS);
    expect(worn.object.position.toArray()).toEqual(attachmentPoints(DEFAULT_DIMS).HatAttachment);
    const tall = dimsForScales('R15', { ...DEFAULT_SCALES, height: 1.05, head: 0.95 });
    worn.fit(tall);
    expect(worn.object.position.y).toBeCloseTo(attachmentPoints(tall).HatAttachment[1], 6);
    expect(worn.object.scale.x).toBeCloseTo(0.95, 6);
    worn.dispose();
  });

  it('returns nothing for an empty accessory', () => {
    expect(wearAccessory(emptyAccessory())).toBeNull();
  });
});
