'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/primitives';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const noopSubscribe = () => () => {};

export function VoiceMicButton({
  onTranscript,
  disabled,
}: {
  onTranscript: (text: string) => void;
  disabled?: boolean;
}) {
  const supported = useSyncExternalStore(
    noopSubscribe,
    () => getSpeechRecognitionCtor() !== null,
    () => false
  );
  const [listening, setListening] = useState(false);
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionInstanceLike | null>(null);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  function toggleListening() {
    if (!supported) {
      setErrorNote('Voice input unavailable in this browser.');
      return;
    }

    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    setErrorNote(null);
    const recognition = new Ctor();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        const phrase = res?.[0]?.transcript ?? '';
        combined += phrase;
      }
      if (combined.trim()) {
        onTranscript(combined.trim());
      }
    };

    recognition.onerror = (event) => {
      setListening(false);
      if (event.error === 'not-allowed') {
        setErrorNote('Microphone permission denied.');
      } else {
        setErrorNote('Voice capture ended; you can type anytime.');
      }
    };

    recognition.onend = () => {
      setListening(false);
    };

    recRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setErrorNote('Could not start voice input.');
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <Button
        type="button"
        variant={listening ? 'danger' : 'outline'}
        size="md"
        onClick={toggleListening}
        disabled={disabled || !supported}
        title={
          supported
            ? listening
              ? 'Stop voice input'
              : 'Speak order request (en-IN)'
            : 'Voice input unavailable in this browser — type your request'
        }
        aria-label={listening ? 'Stop voice input' : 'Start voice input'}
      >
        {listening ? (
          <span className="inline-flex items-center gap-1">
            <MicOff className="h-4 w-4" aria-hidden="true" />
            <span className="inline-flex h-3 items-end gap-0.5" aria-hidden="true">
              <span
                className="h-full w-0.5 rounded-full bg-white origin-bottom"
                style={{ animation: 'twiggy-equalizer 650ms ease-in-out infinite' }}
              />
              <span
                className="h-full w-0.5 rounded-full bg-white origin-bottom"
                style={{ animation: 'twiggy-equalizer 650ms ease-in-out 160ms infinite' }}
              />
              <span
                className="h-full w-0.5 rounded-full bg-white origin-bottom"
                style={{ animation: 'twiggy-equalizer 650ms ease-in-out 320ms infinite' }}
              />
            </span>
          </span>
        ) : (
          <Mic className="h-4 w-4" aria-hidden="true" />
        )}
      </Button>
      {errorNote && (
        <span className="hidden text-[11px] text-[#9F1239] sm:inline">
          {errorNote}
        </span>
      )}
    </div>
  );
}

export function SpeakMessageButton({ text }: { text: string }) {
  const supported = useSyncExternalStore(
    noopSubscribe,
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
    () => false
  );
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  if (!supported || !text.trim()) return null;

  function toggleSpeak() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const cleaned = text
      .replace(/```[\s\S]*?```/g, '')
      .replace(/[*_`#]/g, '')
      .slice(0, 500);
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = 'en-IN';
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  return (
    <button
      type="button"
      onClick={toggleSpeak}
      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#57534E] hover:bg-[#F7F3EC] hover:text-[#1C1917]"
      aria-label={speaking ? 'Stop speaking response' : 'Listen to response'}
    >
      {speaking ? <VolumeX className="h-3.5 w-3.5 text-[#EA580C]" /> : <Volume2 className="h-3.5 w-3.5" />}
      {speaking ? 'Stop' : 'Listen'}
    </button>
  );
}
