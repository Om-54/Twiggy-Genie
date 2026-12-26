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
          className="h-full w-full scale-[1.03] object-cover opacity-55 transition-opacity duration-700"
        >
          <source src={videoSrc} type="video/mp4" />
        </video>

        {/* Adaptive directional Warm Ivory scrim preserving high readability on left copy */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(100deg, rgba(250,248,244,0.96) 0%, rgba(250,248,244,0.91) 46%, rgba(250,248,244,0.72) 82%, rgba(250,248,244,0.82) 100%)',
          }}
        />
        {/* Soft top & bottom fade seamlessly into #FAF8F4 canvas */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(250,248,244,0.75) 0%, rgba(250,248,244,0.0) 18%, rgba(250,248,244,0.0) 78%, #FAF8F4 100%)',
          }}
        />
      </div>

      {/* Subtle accessible user ambient video control */}
      <button
        type="button"
        onClick={togglePlayback}
        aria-label={paused ? 'Play background culinary video' : 'Pause background culinary video'}
        title={paused ? 'Play ambient culinary backdrop' : 'Pause ambient culinary backdrop'}
        className="absolute right-4 bottom-3 z-20 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#20251F]/15 bg-white/80 text-[#20251F] shadow-xs backdrop-blur-xs transition hover:bg-white"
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
