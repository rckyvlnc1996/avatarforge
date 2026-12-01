import { describe, expect, it } from 'vitest';

// Vitest replaces CSS imports (even ?raw) with empty modules, so read the files with Node's fs. src/ has no Node typings.
type NodeFs = { readFileSync(path: URL, encoding: 'utf8'): string };
const nodeFs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): NodeFs } }).process.getBuiltinModule('node:fs');
const read = (rel: string) => nodeFs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const tokensCss = read('./tokens.css');
const baseCss = read('./base.css');
const uiCss = read('./ui.css');
const editorCss = read('../modules/editor/editor.css');

/** WCAG 2.x relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Not a #rrggbb colour: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(m[1]!.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

function token(name: string): string {
  const m = new RegExp(`--${name}:\\s*([^;]+);`).exec(tokensCss);
  if (!m) throw new Error(`Missing token --${name}`);
  return m[1]!.trim();
}

/** The declaration block of the first rule whose selector is exactly `selector`. */
function rule(css: string, selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`).exec(css);
  if (!m) throw new Error(`Missing rule ${selector}`);
  return m[1]!;
}

function px(value: string): number {
  const v = value.trim();
  if (v === 'var(--touch)') return px(token('touch'));
  const m = /^(\d+(?:\.\d+)?)px$/.exec(v);
  if (!m) throw new Error(`Not a px size: ${v}`);
  return Number(m[1]);
}

function decl(block: string, prop: string): string {
  const m = new RegExp(`(?:^|[;{\\s])${prop}:\\s*([^;]+);`).exec(block);
  if (!m) throw new Error(`Missing ${prop}`);
  return m[1]!;
}

const SURFACES = ['bg', 'bg-2', 'surface', 'surface-2', 'surface-3'];

describe('colour contrast (WCAG 1.4.3 / 1.4.11)', () => {
  it('computes known ratios', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });

  it.each(['text', 'text-muted', 'text-faint', 'accent', 'success', 'warning', 'danger'])('--%s text is ≥ 4.5:1 on every surface', (fg) => {
    for (const bg of SURFACES) expect(contrast(token(fg), token(bg)), `--${fg} on --${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it('every colour stop of the gradients that carry white text is ≥ 4.5:1', () => {
    for (const name of ['gradient', 'gradient-hero']) {
      const stops = token(name).match(/#[0-9a-f]{6}/gi) ?? [];
      expect(stops.length).toBeGreaterThan(1);
      for (const stop of stops) expect(contrast(token('primary-text'), stop), `${name} ${stop}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(token('primary-text'), token('primary'))).toBeGreaterThanOrEqual(4.5);
  });

  it('white on --danger-strong (danger button, error toast) is ≥ 4.5:1', () => {
    expect(contrast('#ffffff', token('danger-strong'))).toBeGreaterThanOrEqual(4.5);
  });

  it('form control borders are ≥ 3:1 against the surfaces they sit on', () => {
    for (const bg of ['bg', 'bg-2', 'surface', 'surface-2']) expect(contrast(token('border-strong'), token(bg)), `on --${bg}`).toBeGreaterThanOrEqual(3);
    expect(decl(rule(baseCss, '.af-input'), 'border')).toContain('var(--border-strong)');
    expect(decl(rule(uiCss, '.af-textarea'), 'border')).toContain('var(--border-strong)');
  });

  it('inputs show a visible focus indicator', () => {
    expect(rule(baseCss, '.af-input:focus-visible')).toMatch(/outline: 3px solid var\(--focus\)/);
    expect(contrast(token('focus'), token('bg-2'))).toBeGreaterThanOrEqual(3);
  });
});

describe('target sizes (44px minimum)', () => {
  it('--touch is at least 44px', () => {
    expect(px(token('touch'))).toBeGreaterThanOrEqual(44);
  });

  it.each([
    ['ui', '.af-chip', 'min-height'],
    ['ui', '.af-chip', 'min-width'],
    ['ui', '.af-btn', 'min-height'],
    ['ui', '.af-toast-close', 'width'],
    ['ui', '.af-toast-close', 'height'],
    ['editor', '.af-editor-save', 'min-height'],
    ['editor', '.af-layer-row .af-icon-btn', 'width'],
    ['editor', '.af-layer-row .af-icon-btn', 'min-height'],
    ['editor', '.af-range', 'min-height'],
  ])('%s.css %s %s', (file, selector, prop) => {
    expect(px(decl(rule(file === 'ui' ? uiCss : editorCss, selector), prop))).toBeGreaterThanOrEqual(44);
  });
});
