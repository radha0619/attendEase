'use client';

import { useEffect, useRef } from 'react';

export default function CursorGlow() {
  const fxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = fxRef.current;
    if (!el) return;

    let rafId = 0;
    let nextX = window.innerWidth / 2;
    let nextY = window.innerHeight / 2;

    const flush = () => {
      rafId = 0;
      el.style.setProperty('--cx', `${nextX}px`);
      el.style.setProperty('--cy', `${nextY}px`);
    };

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      nextX = e.clientX;
      nextY = e.clientY;
      el.classList.add('is-active');
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const handleLeave = () => {
      el.classList.remove('is-active');
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    document.addEventListener('mouseleave', handleLeave);
    window.addEventListener('blur', handleLeave);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handleMove);
      document.removeEventListener('mouseleave', handleLeave);
      window.removeEventListener('blur', handleLeave);
    };
  }, []);

  return (
    <div ref={fxRef} className="cursor-glow-fx" aria-hidden="true">
      <div className="cursor-glow-grid" />
      <div className="cursor-glow-spot" />
    </div>
  );
}
