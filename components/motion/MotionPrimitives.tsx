'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

export interface ScrollRevealProps {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
}

/**
 * Progressive GPU-composited reveal on viewport entry.
 * Honors `prefers-reduced-motion: reduce` and keeps interactive controls immediately clickable.
 */
export function ScrollReveal({
  children,
  delayMs = 0,
  className = '',
}: ScrollRevealProps) {
  return (
    <div
      style={delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined}
      className={`animate-slide-up motion-reduce:animate-none ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Adaptive looping ambient culinary video backdrop for the Homepage Hero.
 * Layered behind an intelligent Warm Ivory directional veil so hero typography stays >12:1 contrast
 * and interactions are never disturbed (`pointer-events-none`). Includes quiet Play/Pause control.
 */
export function HeroVideoBackdrop({
  videoSrc = '/videos/hero-culinary.mp4',
  posterSrc = '/images/food/north-indian-veg.webp',
}: {
  videoSrc?: string;
  posterSrc?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced && videoRef.current) {
      videoRef.current.pause();
    }
  }, []);

  function togglePlayback() {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play();
    } else {
      vid.pause();
    }
  }

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
      >
        <video
          ref={videoRef}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster={posterSrc}
          onPlay={() => setPaused(false)}
          onPause={() => setPaused(true)}
          className="h-full w-full scale-[1.02] object-cover object-center opacity-100 brightness-[0.98] contrast-[1.06] saturate-[1.2] transition-opacity duration-700"
        >
          <source src={videoSrc} type="video/mp4" />
        </video>

        {/* Adaptive regional Warm Ivory gradient: calm veil behind text, vivid crisp footage elsewhere */}
        <div
          className="hidden lg:block absolute inset-0"
          style={{
            background:
              'linear-gradient(98deg, rgba(250,248,244,0.82) 0%, rgba(250,248,244,0.62) 34%, rgba(250,248,244,0.22) 55%, rgba(250,248,244,0.03) 76%, rgba(250,248,244,0.08) 100%)',
          }}
        />
        {/* Mobile & tablet scrim: lets top & edges gleam while protecting vertical stacked typography */}
        <div
          className="lg:hidden absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(250,248,244,0.22) 0%, rgba(250,248,244,0.84) 18%, rgba(250,248,244,0.88) 72%, rgba(250,248,244,0.42) 100%)',
          }}
        />
        {/* Soft lower horizon blend into #FAF8F4 */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(250,248,244,0.18) 0%, rgba(250,248,244,0.0) 10%, rgba(250,248,244,0.0) 84%, #FAF8F4 100%)',
          }}
        />
      </div>

      {/* Subtle accessible user ambient video control */}
      <button
        type="button"
        onClick={togglePlayback}
        aria-label={paused ? 'Play background culinary video' : 'Pause background culinary video'}
        title={paused ? 'Play ambient culinary backdrop' : 'Pause ambient culinary backdrop'}
        className="absolute right-4 bottom-3 z-20 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#20251F]/20 bg-white/90 text-[#20251F] shadow-sm backdrop-blur-xs transition hover:bg-white"
      >
        {paused ? (
          <Play className="h-3.5 w-3.5 translate-x-[0.5px]" aria-hidden="true" />
        ) : (
          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>
    </>
  );
}
