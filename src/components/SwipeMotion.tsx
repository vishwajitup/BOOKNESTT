'use client';

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

/* -------------------------------------------------------------------------- */
/*  1. SlideTabs: Gliding Segmented Pill Control                              */
/* -------------------------------------------------------------------------- */

export interface SlideTabItem<T extends string = string> {
  id: T;
  label: string;
  badge?: number | string;
  icon?: React.ReactNode;
}

export function SlideTabs<T extends string = string>({
  tabs,
  activeId,
  onChange,
  ariaLabel,
  variant = 'light',
  fullWidth = false,
  className = '',
}: {
  tabs: readonly SlideTabItem<T>[];
  activeId: T;
  onChange: (id: T, direction: 1 | -1) => void;
  ariaLabel: string;
  variant?: 'light' | 'navy' | 'portal' | 'portal-admin' | 'sub';
  fullWidth?: boolean;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const measure = useCallback(() => {
    const activeBtn = btnRefs.current.get(activeId);
    const container = containerRef.current;
    if (!activeBtn || !container) return;
    setIndicator({
      left: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
      ready: true,
    });
  }, [activeId]);

  useLayoutEffect(() => {
    measure();
  }, [measure, tabs]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const handleSelect = (nextId: T) => {
    if (nextId === activeId) return;
    const prevIdx = tabs.findIndex((t) => t.id === activeId);
    const nextIdx = tabs.findIndex((t) => t.id === nextId);
    const direction: 1 | -1 = nextIdx >= prevIdx ? 1 : -1;
    onChange(nextId, direction);
  };

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`slide-tabs slide-tabs-${variant} ${fullWidth ? 'slide-tabs-full' : ''} ${className}`}
    >
      <span
        className={`slide-tabs-indicator slide-tabs-indicator-${variant}`}
        aria-hidden="true"
        style={{
          transform: `translate3d(${indicator.left}px, 0, 0)`,
          width: `${indicator.width}px`,
          opacity: indicator.ready ? 1 : 0,
        }}
      />
      {tabs.map((tab) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              if (el) btnRefs.current.set(tab.id, el);
              else btnRefs.current.delete(tab.id);
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`slide-tab-btn ${isActive ? 'is-active' : ''}`}
            onClick={() => handleSelect(tab.id)}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span className={`slide-tab-badge ${isActive ? 'is-active' : ''}`}>{tab.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  2. SlidePanel: Directional Slide Transition + Optional Swipe Gestures     */
/* -------------------------------------------------------------------------- */

export function SlidePanel({
  slideKey,
  direction = 1,
  onSwipeLeft,
  onSwipeRight,
  className = '',
  children,
}: {
  slideKey: string | number;
  direction?: 1 | -1;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const pointerStart = useRef<{ x: number; y: number } | null>(null);

  return (
    <div
      key={slideKey}
      className={`slide-panel ${direction >= 0 ? 'slide-panel-forward' : 'slide-panel-backward'} ${className}`}
      onPointerDown={(e) => {
        if (!onSwipeLeft && !onSwipeRight) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('input, select, textarea, button, a')) return;
        pointerStart.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        if (!pointerStart.current) return;
        const dx = e.clientX - pointerStart.current.x;
        const dy = e.clientY - pointerStart.current.y;
        pointerStart.current = null;
        if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0 && onSwipeLeft) onSwipeLeft();
          if (dx > 0 && onSwipeRight) onSwipeRight();
        }
      }}
      onPointerCancel={() => {
        pointerStart.current = null;
      }}
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. SwipeDeck: Pointer-Draggable Carousel / Slide Track                    */
/* -------------------------------------------------------------------------- */

export function SwipeDeck<T>({
  items,
  renderItem,
  keyExtractor,
  title,
  subtitle,
  headerRight,
  slidesPerView = { mobile: 1, tablet: 2, desktop: 3 },
  gap = 14,
  autoPlayMs = 0,
  showArrows = true,
  showDots = true,
  variant = 'light',
  className = '',
  activeIndex: controlledIndex,
  onIndexChange,
}: {
  items: readonly T[];
  renderItem: (item: T, index: number, isVisible: boolean) => React.ReactNode;
  keyExtractor: (item: T, index: number) => string | number;
  title?: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  slidesPerView?: { mobile?: number; tablet?: number; desktop?: number };
  gap?: number;
  autoPlayMs?: number;
  showArrows?: boolean;
  showDots?: boolean;
  variant?: 'light' | 'dark';
  className?: string;
  activeIndex?: number;
  onIndexChange?: (idx: number) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(960);
  const [internalIndex, setInternalIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const dragState = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    locked: 'none' | 'horizontal' | 'vertical';
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setViewportWidth(el.clientWidth);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const visibleCount = useMemo(() => {
    const mobile = slidesPerView.mobile ?? 1;
    const tablet = slidesPerView.tablet ?? 2;
    const desktop = slidesPerView.desktop ?? 3;
    const raw =
      viewportWidth < 580 ? mobile : viewportWidth < 940 ? tablet : desktop;
    return Math.max(1, Math.min(raw, Math.max(1, items.length)));
  }, [viewportWidth, slidesPerView, items.length]);

  const maxIndex = Math.max(0, items.length - visibleCount);
  const currentIndex = Math.min(
    maxIndex,
    Math.max(0, controlledIndex !== undefined ? controlledIndex : internalIndex)
  );

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(maxIndex, next));
      if (controlledIndex === undefined) setInternalIndex(clamped);
      onIndexChange?.(clamped);
    },
    [controlledIndex, maxIndex, onIndexChange]
  );

  useEffect(() => {
    if (currentIndex > maxIndex) {
      goTo(maxIndex);
    }
  }, [currentIndex, maxIndex, goTo]);

  useEffect(() => {
    if (!autoPlayMs || maxIndex <= 0 || isPaused || isDragging) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = setInterval(() => {
      goTo(currentIndex >= maxIndex ? 0 : currentIndex + 1);
    }, autoPlayMs);
    return () => clearInterval(timer);
  }, [autoPlayMs, currentIndex, maxIndex, isPaused, isDragging, goTo]);

  const slideWidthPx = useMemo(() => {
    if (viewportWidth <= 0) return 300;
    return (viewportWidth - gap * (visibleCount - 1)) / visibleCount;
  }, [viewportWidth, gap, visibleCount]);

  const stepPx = slideWidthPx + gap;
  const baseTranslatePx = -currentIndex * stepPx;

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (items.length <= visibleCount) return;
    dragState.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      locked: 'none',
      moved: false,
    };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const st = dragState.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;

    if (st.locked === 'none') {
      if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.15) {
        st.locked = 'vertical';
        dragState.current = null;
        return;
      }
      st.locked = 'horizontal';
      st.moved = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }

    if (st.locked === 'horizontal') {
      // Apply rubber-band resistance past start or end bounds
      const atStart = currentIndex === 0 && dx > 0;
      const atEnd = currentIndex >= maxIndex && dx < 0;
      const adjusted = atStart || atEnd ? dx * 0.28 : dx;
      setDragOffset(adjusted);
    }
  }

  function finishDrag(e: React.PointerEvent<HTMLDivElement>) {
    const st = dragState.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const elapsed = Math.max(16, performance.now() - st.startTime);
    const velocity = dx / elapsed; // px per ms

    if (st.moved) {
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 90);
    }

    dragState.current = null;
    setIsDragging(false);
    setDragOffset(0);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (st.locked !== 'horizontal') return;

    const threshold = Math.min(72, slideWidthPx * 0.24);
    if (dx < -threshold || velocity < -0.38) {
      const steps = Math.abs(dx) > slideWidthPx * 1.15 ? 2 : 1;
      goTo(currentIndex + steps);
    } else if (dx > threshold || velocity > 0.38) {
      const steps = Math.abs(dx) > slideWidthPx * 1.15 ? 2 : 1;
      goTo(currentIndex - steps);
    }
  }

  if (items.length === 0) return null;

  const pageCount = maxIndex + 1;

  return (
    <section
      className={`swipe-deck swipe-deck-${variant} ${className}`}
      aria-roledescription="carousel"
      aria-label={title || 'Interactive slide deck'}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goTo(currentIndex - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          goTo(currentIndex + 1);
        }
      }}
    >
      {(title || subtitle || headerRight || (showArrows && maxIndex > 0)) && (
        <div className="swipe-deck-header">
          <div>
            {title && <h2 className="swipe-deck-title">{title}</h2>}
            {subtitle && <p className="swipe-deck-sub">{subtitle}</p>}
          </div>
          <div className="swipe-deck-controls">
            {headerRight}
            {showArrows && maxIndex > 0 && (
              <div className="swipe-arrow-group">
                <button
                  type="button"
                  className="swipe-arrow-btn"
                  onClick={() => goTo(currentIndex - 1)}
                  disabled={currentIndex <= 0}
                  aria-label="Previous slide"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="swipe-arrow-btn"
                  onClick={() => goTo(currentIndex + 1)}
                  disabled={currentIndex >= maxIndex}
                  aria-label="Next slide"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div
        ref={viewportRef}
        className={`swipe-deck-viewport ${isDragging ? 'is-dragging' : ''} ${items.length > visibleCount ? 'is-draggable' : ''}`}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClickCapture={(e) => {
          if (suppressClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        <div
          className="swipe-deck-track"
          style={{
            gap: `${gap}px`,
            transform: `translate3d(${baseTranslatePx + dragOffset}px, 0, 0)`,
            transition: isDragging
              ? 'none'
              : 'transform 0.48s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {items.map((item, idx) => {
            const isVisible = idx >= currentIndex && idx < currentIndex + visibleCount;
            return (
              <div
                key={keyExtractor(item, idx)}
                className="swipe-deck-slide"
                style={{ width: `${slideWidthPx}px` }}
              >
                {renderItem(item, idx, isVisible)}
              </div>
            );
          })}
        </div>
      </div>

      {showDots && pageCount > 1 && (
        <div className="swipe-dots" role="tablist" aria-label="Slide pagination">
          {Array.from({ length: pageCount }, (_, idx) => (
            <button
              key={idx}
              type="button"
              role="tab"
              aria-selected={idx === currentIndex}
              aria-label={`Slide ${idx + 1} of ${pageCount}`}
              className={`swipe-dot ${idx === currentIndex ? 'is-active' : ''}`}
              onClick={() => goTo(idx)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  4. SlideDrawer: Swipe-to-Dismiss Left/Right Slide-Over Drawer             */
/* -------------------------------------------------------------------------- */

export function SlideDrawer({
  open,
  onClose,
  title,
  subtitle,
  side = 'right',
  width = 430,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  side?: 'left' | 'right';
  width?: number;
  children: React.ReactNode;
}) {
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragOffsetRef = useRef(0);
  const startRef = useRef<{ x: number; y: number; active: boolean } | null>(null);

  useEffect(() => {
    if (!open) return;
    dragOffsetRef.current = 0;
    setDragOffset(0);
    setDragging(false);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className={`drawer-panel drawer-${side} ${dragging ? 'is-dragging' : ''}`}
        style={{
          width: `min(${width}px, 92vw)`,
          transform: dragOffset ? `translate3d(${dragOffset}px, 0, 0)` : undefined,
        }}
        onPointerDown={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('input, select, textarea, button, a')) return;
          startRef.current = { x: e.clientX, y: e.clientY, active: false };
        }}
        onPointerMove={(e) => {
          const st = startRef.current;
          if (!st) return;
          const dx = e.clientX - st.x;
          const dy = e.clientY - st.y;
          if (!st.active) {
            if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
            if (Math.abs(dy) > Math.abs(dx)) {
              startRef.current = null;
              return;
            }
            const validDir = (side === 'right' && dx > 0) || (side === 'left' && dx < 0);
            if (!validDir) {
              startRef.current = null;
              return;
            }
            st.active = true;
            setDragging(true);
          }
          if (st.active) {
            const clamped = side === 'right' ? Math.max(0, dx) : Math.min(0, dx);
            dragOffsetRef.current = clamped;
            setDragOffset(clamped);
          }
        }}
        onPointerUp={() => {
          if (startRef.current?.active && Math.abs(dragOffsetRef.current) > 85) {
            startRef.current = null;
            dragOffsetRef.current = 0;
            setDragging(false);
            setDragOffset(0);
            onClose();
            return;
          }
          startRef.current = null;
          dragOffsetRef.current = 0;
          setDragging(false);
          setDragOffset(0);
        }}
        onPointerCancel={() => {
          startRef.current = null;
          dragOffsetRef.current = 0;
          setDragging(false);
          setDragOffset(0);
        }}
      >
        <div className="drawer-header">
          <div>
            <h3 className="drawer-title">{title}</h3>
            {subtitle && <p className="drawer-subtitle">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close drawer"
          >
            <X size={16} />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
        <div className="drawer-swipe-hint">
          Swipe {side === 'right' ? 'right →' : '← left'} or press Esc to close
        </div>
      </aside>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  5. SwipeActionCard: Horizontal Swipeable Action Card for Mobile / Deck    */
/* -------------------------------------------------------------------------- */

export function SwipeActionCard({
  onSwipeRight,
  onSwipeLeft,
  rightLabel,
  leftLabel,
  rightTone = 'green',
  leftTone = 'blue',
  disabled = false,
  className = '',
  children,
}: {
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  rightLabel?: string;
  leftLabel?: string;
  rightTone?: 'green' | 'blue' | 'amber' | 'red';
  leftTone?: 'green' | 'blue' | 'amber' | 'red';
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const offsetRef = useRef(0);
  const startRef = useRef<{ x: number; y: number; active: boolean } | null>(null);

  const canSwipe = !disabled && (Boolean(onSwipeRight) || Boolean(onSwipeLeft));
  const TRIGGER_PX = 84;

  return (
    <div className={`swipe-card-shell ${className}`}>
      {canSwipe && (
        <div className="swipe-card-underlay" aria-hidden="true">
          <div
            className={`swipe-card-cue swipe-cue-left swipe-tone-${rightTone}`}
            style={{ opacity: offsetX > 14 ? Math.min(1, offsetX / TRIGGER_PX) : 0 }}
          >
            {rightLabel || 'Confirm'}
          </div>
          <div
            className={`swipe-card-cue swipe-cue-right swipe-tone-${leftTone}`}
            style={{ opacity: offsetX < -14 ? Math.min(1, Math.abs(offsetX) / TRIGGER_PX) : 0 }}
          >
            {leftLabel || 'Action'}
          </div>
        </div>
      )}

      <div
        className={`swipe-card-surface ${dragging ? 'is-dragging' : ''}`}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: dragging ? 'none' : 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        onPointerDown={(e) => {
          if (!canSwipe) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest('button, a, input, select')) return;
          startRef.current = { x: e.clientX, y: e.clientY, active: false };
        }}
        onPointerMove={(e) => {
          const st = startRef.current;
          if (!st || !canSwipe) return;
          const dx = e.clientX - st.x;
          const dy = e.clientY - st.y;
          if (!st.active) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            if (Math.abs(dy) > Math.abs(dx)) {
              startRef.current = null;
              return;
            }
            st.active = true;
            setDragging(true);
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
          }
          if (st.active) {
            let next = dx;
            if (next > 0 && !onSwipeRight) next *= 0.15;
            if (next < 0 && !onSwipeLeft) next *= 0.15;
            next = Math.max(-130, Math.min(130, next));
            offsetRef.current = next;
            setOffsetX(next);
          }
        }}
        onPointerUp={(e) => {
          const st = startRef.current;
          const finalOffset = offsetRef.current;
          startRef.current = null;
          offsetRef.current = 0;
          setDragging(false);
          try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          } catch {
            // Ignore
          }
          if (st?.active) {
            if (finalOffset >= TRIGGER_PX && onSwipeRight) {
              onSwipeRight();
            } else if (finalOffset <= -TRIGGER_PX && onSwipeLeft) {
              onSwipeLeft();
            }
          }
          setOffsetX(0);
        }}
        onPointerCancel={() => {
          startRef.current = null;
          offsetRef.current = 0;
          setDragging(false);
          setOffsetX(0);
        }}
      >
        {children}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  6. ScrollProgressBar & ScrollReveal: Scroll-Based Effects                 */
/* -------------------------------------------------------------------------- */

export function ScrollProgressBar() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let rafId = 0;

    function update() {
      rafId = 0;
      const doc = document.documentElement;
      const scrollTop = window.scrollY || doc.scrollTop || 0;
      const scrollHeight = doc.scrollHeight - window.innerHeight;
      const next = scrollHeight > 24 ? Math.min(1, Math.max(0, scrollTop / scrollHeight)) : 0;
      setProgress(next);
    }

    function onScroll() {
      if (rafId) return;
      rafId = requestAnimationFrame(update);
    }

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  if (progress <= 0.01) return null;

  return (
    <div className="scroll-progress-track" aria-hidden="true">
      <div
        className="scroll-progress-fill"
        style={{ transform: `scaleX(${progress})` }}
      />
    </div>
  );
}

export function ScrollReveal({
  direction = 'up',
  delay = 0,
  className = '',
  children,
}: {
  direction?: 'up' | 'left' | 'right' | 'scale';
  delay?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setVisible(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`scroll-reveal scroll-reveal-${direction} ${visible ? 'is-visible' : ''} ${className}`}
      style={{ ['--reveal-delay' as string]: delay }}
    >
      {children}
    </div>
  );
}
