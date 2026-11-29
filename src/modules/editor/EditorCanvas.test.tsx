import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectDocument, type Layer } from '../core/schema';
import { AssetCache } from './assets';
import { EditorCanvas, type EditorCanvasProps } from './EditorCanvas';
import { makeShape } from './layers';
import { fitView, toScreen } from './view';

const SIZE = 400;

describe('EditorCanvas gestures', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: SIZE, bottom: SIZE, width: SIZE, height: SIZE, toJSON: () => ({}) });
    Object.assign(Element.prototype, { setPointerCapture: () => undefined });
  });
  afterEach(() => vi.restoreAllMocks());

  it('a second finger landing mid-drag puts the moved layer back before pinching', () => {
    const shape = makeShape('rect', { x: 100, y: 100, width: 200, height: 200 }, '#ff0000', 2);
    let doc = { ...createProjectDocument('tshirt', 'A'), layers: [shape as Layer] };
    const onLive = vi.fn((change: (layers: Layer[]) => Layer[]) => {
      doc = { ...doc, layers: change(doc.layers) };
    });
    const onBeginGesture = vi.fn();
    const noop = () => undefined;
    const props: EditorCanvasProps = {
      doc,
      assets: new AssetCache(noop),
      assetsVersion: 0,
      tool: 'select',
      color: '#000000',
      size: 4,
      selectedId: shape.id,
      showGuide: false,
      preview: false,
      fitSignal: 0,
      onSelect: noop,
      onBeginGesture,
      onLive,
      onAddLayer: noop,
      onPaintCommit: async () => undefined,
      onFillTap: noop,
      onPickColor: noop,
      onTextTap: noop,
      onLongPress: noop,
      onMessage: noop,
      designRef: { current: null },
    };
    const { container } = render(<EditorCanvas {...props} />);
    const canvas = container.querySelector('canvas')!;
    const v = fitView({ width: SIZE, height: SIZE }, doc.canvas);
    const start = toScreen(v, { x: 200, y: 200 }); // centre of the shape, away from its handles

    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: start.x, clientY: start.y, pointerType: 'touch' });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: start.x + 40, clientY: start.y + 30, pointerType: 'touch' });
    expect(onBeginGesture).toHaveBeenCalledTimes(1);
    expect(doc.layers[0]!.x).not.toBe(100);

    fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 10, clientY: 10, pointerType: 'touch' });
    expect(doc.layers[0]).toEqual(shape);
  });
});
