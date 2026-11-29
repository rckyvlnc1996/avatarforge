import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { emitAppEvent } from '../core/events';
import { ToastProvider } from '../shared/ui';
import { AcademyScreen } from './AcademyScreen';
import { back, handleEvent, parseProgress, recordProgress, routeMatches, skip, start, type Tutorial } from './engine';
import { reloadAcademyForTests, startTutorial } from './store';
import { TutorialOverlay } from './TutorialOverlay';
import { getTutorial, TUTORIALS } from './tutorials';

const demo: Tutorial = {
  id: 'demo',
  title: 'Demo',
  summary: '',
  icon: '',
  minutes: 1,
  steps: [
    { id: 'a', title: 'Go to Create', body: '', trigger: { route: '/create' } },
    { id: 'b', title: 'Make pants', body: '', trigger: { event: 'project-created', when: (e) => e.type === 'project-created' && e.clothingType === 'pants' } },
    { id: 'c', title: 'Add a layer', body: '', trigger: { event: 'layer-added' } },
  ],
};

describe('tutorial engine', () => {
  it('advances only when the step’s real action happens', () => {
    let s = start(demo, {});
    s = handleEvent(s, demo, { type: 'layer-added' }); // wrong action for step 1
    expect(s.step).toBe(0);
    s = handleEvent(s, demo, { type: 'route', path: '/create' });
    expect(s.step).toBe(1);
    s = handleEvent(s, demo, { type: 'project-created', clothingType: 'shirt' }); // wrong clothing type
    expect(s.step).toBe(1);
    s = handleEvent(s, demo, { type: 'project-created', clothingType: 'pants' });
    s = handleEvent(s, demo, { type: 'layer-added' });
    expect(s).toEqual({ tutorialId: 'demo', step: 3, finished: true });
    expect(handleEvent(s, demo, { type: 'layer-added' })).toBe(s); // finished sessions ignore events
  });

  it('matches exact routes and route prefixes', () => {
    expect(routeMatches({ route: '/export' }, '/export')).toBe(true);
    expect(routeMatches({ route: '/export' }, '/export/123')).toBe(false);
    expect(routeMatches({ route: '/export/' }, '/export/123')).toBe(true);
    expect(routeMatches({ route: '/export/' }, '/export/')).toBe(false);
  });

  it('skips and goes back within bounds, and resumes saved progress', () => {
    let s = start(demo, {});
    s = back(s, demo);
    expect(s.step).toBe(0);
    s = skip(skip(s, demo), demo);
    expect(s.step).toBe(2);
    const progress = recordProgress({}, s, demo, new Date('2026-11-29T00:00:00Z'));
    expect(progress.demo).toEqual({ step: 2, completed: false, updatedAt: '2026-11-29T00:00:00.000Z' });
    expect(start(demo, progress).step).toBe(2); // resume
    const done = recordProgress(progress, skip(s, demo), demo);
    expect(done.demo?.completed).toBe(true);
    expect(start(demo, done).step).toBe(0); // completed tutorials start over
    expect(parseProgress({ demo: { step: 1, completed: false }, bad: { step: -1 }, junk: 3 })).toEqual({ demo: { step: 1, completed: false, updatedAt: '' } });
  });

  it('every tutorial is usable: steps with titles and triggers, and AI is locked as coming soon', () => {
    for (const t of TUTORIALS) {
      if (t.locked) continue;
      expect(t.steps.length).toBeGreaterThan(1);
      for (const step of t.steps) {
        expect(step.title && step.body).toBeTruthy();
        expect(step.trigger).toBeTruthy();
      }
    }
    expect(getTutorial('ai')?.locked).toMatch(/Coming soon/);
  });
});

describe('Forge Academy in the app', () => {
  beforeEach(() => {
    localStorage.clear();
    reloadAcademyForTests();
  });

  it('runs “Your first pants” with coach marks that follow real actions, with back/skip/exit and saved progress', () => {
    render(
      <ToastProvider>
        <button type="button" data-tour="nav-create">
          Create
        </button>
        <TutorialOverlay />
      </ToastProvider>,
    );
    // jsdom has no layout; give the real button a box like a browser would.
    const target = screen.getByRole('button', { name: 'Create' });
    target.getClientRects = () => [new DOMRect(0, 600, 80, 48)] as unknown as DOMRectList;
    target.getBoundingClientRect = () => new DOMRect(0, 600, 80, 48);
    act(() => startTutorial('first-pants'));
    expect(screen.getByRole('heading', { name: 'Open Create' })).toBeTruthy();
    expect(screen.getByText(/Step 1 of 4/)).toBeTruthy();
    expect(document.querySelector('.af-coach-ring')).not.toBeNull(); // highlights the real Create button

    act(() => emitAppEvent({ type: 'route', path: '/create' }));
    expect(screen.getByRole('heading', { name: 'Pick Classic Pants' })).toBeTruthy();
    expect(screen.getByText('Go to Create to find Classic Pants.')).toBeTruthy(); // target not on screen → hint

    act(() => emitAppEvent({ type: 'project-created', clothingType: 'shirt' }));
    expect(screen.getByRole('heading', { name: 'Pick Classic Pants' })).toBeTruthy(); // a shirt doesn't count
    act(() => emitAppEvent({ type: 'project-created', clothingType: 'pants' }));
    expect(screen.getByRole('heading', { name: 'Colour a leg' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Pick Classic Pants' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip step' }));
    fireEvent.click(screen.getByRole('button', { name: 'Exit' }));
    expect(screen.queryByRole('heading', { name: 'Colour a leg' })).toBeNull();

    // Progress survives a restart; resuming continues at the same step.
    reloadAcademyForTests();
    act(() => startTutorial('first-pants'));
    expect(screen.getByRole('heading', { name: 'Colour a leg' })).toBeTruthy();
    act(() => emitAppEvent({ type: 'layer-added' }));
    act(() => emitAppEvent({ type: 'preview-opened', paired: false }));
    expect(screen.getByRole('heading', { name: /Tutorial complete/ })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('af.academy')!).progress['first-pants'].completed).toBe(true);
  });

  it('lists tutorials with their progress and shows the AI tutorial as coming soon', () => {
    localStorage.setItem('af.academy', JSON.stringify({ progress: { 'first-shirt': { step: 5, completed: true }, layers: { step: 2, completed: false } } }));
    reloadAcademyForTests();
    render(<AcademyScreen />);
    expect(screen.getByRole('button', { name: 'Do again: Your first shirt' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resume: Layers' })).toBeTruthy();
    expect(screen.getByText('Step 3 of 5')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start: Your first pants' })).toBeTruthy();
    expect(screen.getByText(/Coming soon — the AI assistant/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Forge AI assistant/ })).toBeNull();
  });
});
