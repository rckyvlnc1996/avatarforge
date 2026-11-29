import { useEffect, useId, useRef, useState } from 'react';
import { href } from '../shared/router';
import { Button } from '../shared/ui';
import { exitTutorial, previousStep, skipStep, useAcademy } from './store';
import { getTutorial } from './tutorials';
import './academy.css';

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** First visible element for any of the step's `data-tour` targets. */
export function findTarget(targets: string[] | undefined, root: ParentNode = document): HTMLElement | null {
  for (const t of targets ?? []) {
    const els = root.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(t)}"]`);
    for (const el of els) if (el.getClientRects().length > 0) return el;
  }
  return null;
}

/**
 * Coach marks for the running Forge Academy tutorial: a ring around the real control and a small card with the step.
 * It never blocks the app — the ring ignores touches and the card sits at the top or bottom, away from the target.
 */
export function TutorialOverlay() {
  const { session } = useAcademy();
  const tutorial = session ? getTutorial(session.tutorialId) : undefined;
  const step = tutorial && session && !session.finished ? tutorial.steps[session.step] : undefined;
  const [box, setBox] = useState<Box | null>(null);
  const [found, setFound] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const scrolledFor = useRef<string | null>(null);
  const titleId = useId();

  // Follow the target as screens, sheets and layouts change (cheap: a few queries twice a second).
  useEffect(() => {
    if (!step) return;
    const key = `${session?.tutorialId}:${step.id}`;
    const measure = () => {
      const el = findTarget(step.target);
      setSheetOpen(document.querySelector('.af-sheet') !== null);
      setFound(el !== null);
      if (!el) return setBox(null);
      const r = el.getBoundingClientRect();
      if (scrolledFor.current !== key && (r.bottom < 0 || r.top > window.innerHeight)) {
        scrolledFor.current = key;
        el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      }
      setBox((prev) =>
        prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height
          ? prev
          : { top: r.top, left: r.left, width: r.width, height: r.height },
      );
    };
    measure();
    const timer = window.setInterval(measure, 500);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step, session?.tutorialId]);

  if (!session || !tutorial) return null;

  if (session.finished) {
    return (
      <div className="af-coach af-coach--bottom" role="region" aria-labelledby={titleId} aria-live="polite">
        <p className="af-coach-progress">{tutorial.title}</p>
        <h2 id={titleId} className="af-coach-title">
          🎉 Tutorial complete
        </h2>
        <p className="af-coach-body">Nice work. Your progress is saved in Forge Academy.</p>
        <div className="af-coach-actions">
          <a className="af-btn af-btn--secondary" href={href('/academy')} onClick={exitTutorial}>
            More tutorials
          </a>
          <Button onClick={exitTutorial}>Done</Button>
        </div>
      </div>
    );
  }
  if (!step) return null;

  const targetLow = box !== null && box.top + box.height / 2 > window.innerHeight / 2;
  const placement = sheetOpen || targetLow ? 'top' : 'bottom';
  const pad = 6;

  return (
    <>
      {box && (
        <div
          className="af-coach-ring"
          aria-hidden="true"
          style={{ top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 }}
        />
      )}
      <div className={`af-coach af-coach--${placement}`} role="region" aria-labelledby={titleId} aria-live="polite">
        <p className="af-coach-progress">
          {tutorial.title} · Step {session.step + 1} of {tutorial.steps.length}
        </p>
        <h2 id={titleId} className="af-coach-title">
          {step.title}
        </h2>
        <p className="af-coach-body">{step.body}</p>
        {!found && step.hint && <p className="af-coach-hint">{step.hint}</p>}
        <div className="af-coach-actions">
          <Button variant="ghost" onClick={previousStep} disabled={session.step === 0}>
            Back
          </Button>
          <Button variant="ghost" onClick={skipStep}>
            Skip step
          </Button>
          <Button variant="secondary" onClick={exitTutorial}>
            Exit
          </Button>
        </div>
      </div>
    </>
  );
}
