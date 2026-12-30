'use client';

import React, { useEffect, useState } from 'react';

const MIN_DISPLAY_MS = 1500;
const MAX_WAIT_MS = 3600;
const EXIT_DURATION_MS = 700;

const FEATURE_TAGS = ['Donate', 'Borrow', 'Exchange'];

function getStatusMessage(progress: number): string {
  if (progress >= 100) return 'Welcome to BookNest';
  if (progress >= 80) return 'Polishing the bookshelves...';
  if (progress >= 50) return 'Syncing donations, borrows & exchanges...';
  if (progress >= 22) return 'Opening the book catalog...';
  return 'Preparing your reading space...';
}

/**
 * Full-screen brand preloader shown once when the website first opens.
 * Renders on the server so it covers the very first paint, then dismisses smoothly
 * once window load + minimum brand display time complete (with a hard safety cap).
 */
export default function OpeningPreloader() {
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<'loading' | 'leaving' | 'hidden'>('loading');

  useEffect(() => {
    let rafId = 0;
    let finishTimer: ReturnType<typeof setTimeout> | undefined;
    let completeTimer: ReturnType<typeof setTimeout> | undefined;
    let exitTimer: ReturnType<typeof setTimeout> | undefined;
    let maxWaitTimer: ReturnType<typeof setTimeout> | undefined;

    let disposed = false;
    let completed = false;
    let finishing = false;
    let pageLoaded = document.readyState === 'complete';
    let progressValue = 0;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const minDuration = reducedMotion ? 300 : MIN_DISPLAY_MS;
    const finishDuration = reducedMotion ? 80 : 380;
    const exitDuration = reducedMotion ? 120 : EXIT_DURATION_MS;
    const startTime = performance.now();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const restoreScroll = () => {
      document.body.style.overflow = previousOverflow;
    };

    const completeLoading = () => {
      if (disposed || completed) return;
      completed = true;
      window.cancelAnimationFrame(rafId);
      progressValue = 100;
      setProgress(100);
      setStage('leaving');
      restoreScroll();
      exitTimer = setTimeout(() => {
        if (!disposed) setStage('hidden');
      }, exitDuration);
    };

    const startFinish = () => {
      if (disposed || finishing || completed) return;
      finishing = true;

      const fromValue = progressValue;
      const finishStart = performance.now();

      const step = (now: number) => {
        if (disposed || completed) return;
        const t = Math.min(1, (now - finishStart) / finishDuration);
        const eased = 1 - Math.pow(1 - t, 3);
        progressValue = fromValue + (100 - fromValue) * eased;
        setProgress(Math.round(progressValue));
        if (t < 1) rafId = window.requestAnimationFrame(step);
      };
      rafId = window.requestAnimationFrame(step);

      // Timer-backed completion guarantees dismissal even when rAF is throttled
      completeTimer = setTimeout(completeLoading, finishDuration + 40);
    };

    const scheduleFinishWhenReady = () => {
      if (disposed || finishing || !pageLoaded) return;
      const remainingMin = Math.max(0, minDuration - (performance.now() - startTime));
      if (remainingMin === 0) startFinish();
      else finishTimer = setTimeout(startFinish, remainingMin);
    };

    const tickIdle = (now: number) => {
      if (disposed || finishing || completed) return;
      const elapsed = now - startTime;
      const target = pageLoaded ? 94 : 86;
      const tau = reducedMotion ? 60 : 480;
      progressValue = target * (1 - Math.exp(-elapsed / tau));
      setProgress(Math.round(progressValue));
      rafId = window.requestAnimationFrame(tickIdle);
    };
    rafId = window.requestAnimationFrame(tickIdle);

    const onWindowLoad = () => {
      pageLoaded = true;
      scheduleFinishWhenReady();
    };

    if (pageLoaded) {
      scheduleFinishWhenReady();
    } else {
      window.addEventListener('load', onWindowLoad, { once: true });
    }

    // Safety net so slow fonts or images can never trap the visitor on the preloader
    maxWaitTimer = setTimeout(() => {
      pageLoaded = true;
      scheduleFinishWhenReady();
    }, MAX_WAIT_MS);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      if (finishTimer) clearTimeout(finishTimer);
      if (completeTimer) clearTimeout(completeTimer);
      if (exitTimer) clearTimeout(exitTimer);
      if (maxWaitTimer) clearTimeout(maxWaitTimer);
      window.removeEventListener('load', onWindowLoad);
      restoreScroll();
    };
  }, []);

  if (stage === 'hidden') return null;

  const leaving = stage === 'leaving';

  return (
    <div
      className={`opening-preloader${leaving ? ' is-leaving' : ''}`}
      aria-hidden={leaving || undefined}
    >
      <span className="op-sr-only" role="status" aria-live="polite">
        Loading BookNest, please wait.
      </span>

      <div className="op-backdrop" aria-hidden="true">
        <span className="op-glow op-glow-teal" />
        <span className="op-glow op-glow-sky" />
        <span className="op-glow op-glow-indigo" />
        <div className="op-grid" />
      </div>

      <div className="op-content" aria-hidden="true">
        <div className="op-emblem">
          <span className="op-orbit-ring" />
          <span className="op-dashed-ring" />
          <span className="op-satellite">
            <span className="op-satellite-dot" />
          </span>
          <div className="op-logo-medallion">
            <img src="/booknest-logo.png" alt="" className="op-logo" />
          </div>
        </div>

        <div className="op-brand">
          Book<span>Nest</span>
        </div>
        <p className="op-tagline">Digital Public Library &amp; Book Exchange</p>

        <div className="op-progress-wrap">
          <div className="op-progress-meta">
            <span className="op-status-text">{getStatusMessage(progress)}</span>
            <span className="op-percent">{progress}%</span>
          </div>
          <div className="op-progress-track">
            <div className="op-progress-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="op-tags">
          {FEATURE_TAGS.map((tag) => (
            <span key={tag} className="op-tag">
              <span className="op-tag-dot" />
              {tag}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
