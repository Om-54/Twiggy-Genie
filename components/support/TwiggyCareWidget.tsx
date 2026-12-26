'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bike,
  CheckCircle2,
  Compass,
  Mic,
  MicOff,
  Minimize2,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  UserRound,
  X,
} from 'lucide-react';
import { deriveRouteKeyFromPathname, getContextualWelcome } from '@/lib/support/support-context';
import type {
  SupportActionLink,
  SupportCardPayload,
  SupportChatResponse,
  SupportGuideDefinition,
  SupportResponseSource,
} from '@/lib/support/types';
import { GuideSpotlightOverlay } from './GuideSpotlightOverlay';
import { SupportCards } from './SupportCards';
import { TwiggyCareIcon } from './TwiggyCareIcon';

interface SupportChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: SupportResponseSource;
  actions?: SupportActionLink[];
  guide?: SupportGuideDefinition;
  cards?: SupportCardPayload[];
  suggestions?: string[];
  issueSummary?: string;
  feedback?: 'up' | 'down';
  failed?: boolean;
}

const GUIDE_STORAGE_KEY = 'tg_care_active_guide_v1';
const HISTORY_STORAGE_PREFIX = 'tg_care_history_v1:';

interface SpeechRecognitionMinimal {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export default function TwiggyCareWidget({
  initialOpen = true,
  onOpenChange,
  onUnreadChange,
}: {
  initialOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onUnreadChange?: (hasUnread: boolean) => void;
}) {
  const pathname = usePathname() || '/';
  const router = useRouter();

  const [isOpen, setIsOpen] = useState(initialOpen);
  const [hasUnread, setHasUnread] = useState(false);
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [authKey, setAuthKey] = useState<string>('anon');
  const [authenticated, setAuthenticated] = useState(false);
  const [activeGuide, setActiveGuide] = useState<SupportGuideDefinition | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [speechSupported] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const win = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  });

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionMinimal | null>(null);
  const isOpenRef = useRef(isOpen);
  const msgSeqRef = useRef(0);

  const nextMsgId = (prefix: string) => {
    msgSeqRef.current += 1;
    return `${prefix}-${msgSeqRef.current}`;
  };

  function openCarePanel() {
    setIsOpen(true);
    setHasUnread(false);
    onOpenChange?.(true);
    onUnreadChange?.(false);
  }

  function closeCarePanel() {
    setIsOpen(false);
    onOpenChange?.(false);
  }

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  // Verify auth identity and clear/isolate history across logout and account switching
  useEffect(() => {
    let active = true;
    fetch('/api/profile', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return;
        const userId = json?.ok && json?.profile?.user_id ? String(json.profile.user_id) : 'anon';
        setAuthenticated(userId !== 'anon');
        setAuthKey(userId);

        try {
          // Purge any stale history buckets belonging to a different user
          for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
            const k = sessionStorage.key(i);
            if (k && k.startsWith(HISTORY_STORAGE_PREFIX) && k !== `${HISTORY_STORAGE_PREFIX}${userId}`) {
              sessionStorage.removeItem(k);
            }
          }
          const saved = sessionStorage.getItem(`${HISTORY_STORAGE_PREFIX}${userId}`);
          if (saved) {
            const parsed = JSON.parse(saved) as SupportChatMessage[];
            if (Array.isArray(parsed)) {
              setMessages(parsed.slice(-20));
            }
          } else {
            setMessages([]);
          }
        } catch {
          // Storage optional
        }
      })
      .catch(() => {
        if (active) {
          setAuthenticated(false);
          setAuthKey('anon');
        }
      });

    const rafGuide = requestAnimationFrame(() => {
      try {
        const savedGuide = sessionStorage.getItem(GUIDE_STORAGE_KEY);
        if (savedGuide) {
          setActiveGuide(JSON.parse(savedGuide) as SupportGuideDefinition);
        }
      } catch {
        // Ignore
      }
    });

    return () => {
      active = false;
      cancelAnimationFrame(rafGuide);
    };
  }, [pathname]);

  useEffect(() => {
    if (!authKey) return;
    try {
      sessionStorage.setItem(
        `${HISTORY_STORAGE_PREFIX}${authKey}`,
        JSON.stringify(messages.slice(-20))
      );
    } catch {
      // Ignore
    }
  }, [messages, authKey]);

  useEffect(() => {
    if (isOpen && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, isOpen, sending]);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => inputRef.current?.focus(), 140);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  function startGuide(guide: SupportGuideDefinition) {
    setActiveGuide(guide);
    try {
      sessionStorage.setItem(GUIDE_STORAGE_KEY, JSON.stringify(guide));
    } catch {
      // Ignore
    }
    if (pathname !== guide.route) {
      router.push(guide.route);
    }
    closeCarePanel();
  }

  function exitGuide() {
    setActiveGuide(null);
    try {
      sessionStorage.removeItem(GUIDE_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  function handleReset() {
    setMessages([]);
    setVoiceNote(null);
    try {
      sessionStorage.removeItem(`${HISTORY_STORAGE_PREFIX}${authKey}`);
    } catch {
      // Ignore
    }
  }

  function handleToggleMic() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionMinimal;
      webkitSpeechRecognition?: new () => SpeechRecognitionMinimal;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceNote('Voice typing is unavailable in this browser — type your question below.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
          setVoiceNote(null);
        }
      };
      rec.onerror = () => {
        setVoiceNote('Microphone access blocked or unavailable. You can type your question cleanly.');
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setVoiceNote(null);
      setListening(true);
      rec.start();
    } catch {
      setVoiceNote('Microphone unavailable. Please type your support question.');
      setListening(false);
    }
  }

  async function sendQuestion(questionText: string) {
    const clean = questionText.trim();
    if (!clean || sending) return;

    const userMsg: SupportChatMessage = {
      id: nextMsgId('u'),
      role: 'user',
      text: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);
    setVoiceNote(null);

    try {
      const res = await fetch('/api/support/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          context: { pathname },
        }),
      });
      const json = (await res.json()) as SupportChatResponse & { message?: string };

      if (!res.ok || !json.ok) {
        throw new Error(json.message ?? 'Support service is temporarily busy.');
      }

      setAuthenticated(Boolean(json.authenticated));
      const botMsg: SupportChatMessage = {
        id: nextMsgId('a'),
        role: 'assistant',
        text: json.reply,
        source: json.source,
        actions: json.actions,
        guide: json.guide,
        cards: json.cards,
        suggestions: json.suggestions,
        issueSummary: json.issueSummary,
      };
      setMessages((prev) => [...prev, botMsg]);
      if (!isOpenRef.current) {
        setHasUnread(true);
        onUnreadChange?.(true);
      }
    } catch (err) {
      const errMsg: SupportChatMessage = {
        id: nextMsgId('e'),
        role: 'assistant',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to connect right now. Check your connection and try again.',
        failed: true,
        actions: [
          { id: 'open_restaurants', label: 'Browse Kitchens', href: '/restaurants', variant: 'secondary' },
        ],
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(input);
    }
  }

  const routeKey = deriveRouteKeyFromPathname(pathname);
  const welcome = getContextualWelcome({ routeKey }, authenticated);

  const quickActions = [
    {
      label: 'Track an order',
      icon: Bike,
      prompt: 'Where is my order?',
    },
    {
      label: 'Ordering help',
      icon: ShoppingBag,
      prompt: 'How do I place my first order?',
    },
    {
      label: 'Food & allergies',
      icon: ShieldCheck,
      prompt: authenticated ? 'Why was a dish blocked?' : 'How does Safety Passport work?',
    },
    {
      label: 'My account',
      icon: UserRound,
      prompt: 'How do I edit my profile?',
    },
  ];

  const launcherOffsetClass =
    pathname.startsWith('/genie') || pathname.startsWith('/restaurants') || pathname === '/cart'
      ? 'bottom-[84px] right-4 sm:right-5'
      : 'bottom-5 right-4 sm:right-5';

  return (
    <>
      <GuideSpotlightOverlay
        key={activeGuide?.id ?? 'none'}
        guide={activeGuide}
        currentPathname={pathname}
        onExit={exitGuide}
      />

      {!isOpen && (
        <button
          type="button"
          onClick={openCarePanel}
          aria-label="Open Twiggy Care support assistant"
          className={`fixed ${launcherOffsetClass} z-40 inline-flex h-13 w-13 sm:h-14 sm:w-14 cursor-pointer items-center justify-center rounded-2xl border border-[#20251F]/12 bg-white shadow-[0_10px_28px_rgba(32,37,31,0.18)] transition duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_32px_rgba(32,37,31,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C44517] focus-visible:ring-offset-2 motion-reduce:transition-none`}
        >
          <TwiggyCareIcon size={34} />
          {hasUnread && (
            <span
              aria-label="Unread support reply"
              className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-[#C44517] ring-2 ring-white"
            />
          )}
        </button>
      )}

      {isOpen && (
        <section
          role="dialog"
          aria-label="Twiggy Care support window"
          className="fixed right-3 bottom-3 left-3 z-50 flex max-h-[84dvh] flex-col overflow-hidden rounded-3xl border border-[#D8D0C3] bg-[#FAF8F4] shadow-[0_24px_60px_rgba(32,37,31,0.24)] animate-scale-in motion-reduce:animate-none sm:left-auto sm:right-5 sm:bottom-5 sm:w-[392px] sm:max-h-[610px]"
        >
          {/* Compact Branded Header */}
          <header className="flex items-center justify-between gap-2 border-b border-[#E5DFD5] bg-white px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <TwiggyCareIcon size={32} className="shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="font-display text-sm font-extrabold text-[#20251F]">
                    Twiggy Care
                  </h2>
                  <span className="rounded-full bg-[#E9F5EE] px-2 py-0.5 text-[10px] font-bold text-[#214E3A]">
                    AI-powered support
                  </span>
                </div>
                <p className="truncate text-[11px] text-[#555952]">
                  A little help, whenever you need it.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  title="Start a fresh support chat"
                  aria-label="Reset support chat"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-[#555952] hover:bg-[#F3EFE7] hover:text-[#20251F]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={closeCarePanel}
                title="Minimize Twiggy Care"
                aria-label="Minimize support panel"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-[#555952] hover:bg-[#F3EFE7] hover:text-[#20251F]"
              >
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={closeCarePanel}
                title="Close Twiggy Care"
                aria-label="Close support panel"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-[#555952] hover:bg-[#FFE4E6] hover:text-[#9F1239]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Scrollable Support Body */}
          <div ref={listRef} className="flex-1 space-y-2.5 overflow-y-auto bg-[#FAF8F4] px-3.5 py-3 sm:space-y-3 sm:px-4 sm:py-4">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-[#E5DFD5] bg-white p-3.5 shadow-2xs">
                  <p className="font-display text-sm font-extrabold text-[#20251F] sm:text-base">
                    {welcome.headline}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#555952]">
                    {welcome.cue}
                  </p>
                </div>

                {/* 4 Quick-Action Cards (always immediately visible, crisp opaque tiles) */}
                <div className="grid grid-cols-2 gap-2">
                  {quickActions.map((qa) => {
                    const Icon = qa.icon;
                    return (
                      <button
                        key={qa.label}
                        type="button"
                        onClick={() => void sendQuestion(qa.prompt)}
                        className="flex min-h-[48px] cursor-pointer items-center gap-2 rounded-2xl border border-[#E5DFD5] bg-white p-2.5 text-left text-xs font-bold text-[#20251F] shadow-2xs transition duration-150 hover:border-[#C44517]/50 hover:bg-[#FFFDF9] sm:min-h-[54px] sm:p-3"
                      >
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#FAF8F4] text-[#C44517] sm:h-8 sm:w-8">
                          <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                        </span>
                        <span className="leading-snug">{qa.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Context-aware Suggested Questions */}
                <div>
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#555952]">
                    Suggested for this page
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {welcome.suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void sendQuestion(s)}
                        className="cursor-pointer rounded-full border border-[#D8D0C3] bg-white px-3 py-1.5 text-xs font-medium text-[#20251F] transition hover:border-[#214E3A] hover:bg-[#F3FAF6]"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  } animate-fade-in`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                      msg.role === 'user'
                        ? 'rounded-br-sm bg-[#214E3A] text-white'
                        : 'rounded-bl-sm border border-[#E5DFD5] bg-white text-[#20251F]'
                    }`}
                  >
                    {msg.role === 'assistant' && msg.source && (
                      <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#555952]">
                        {msg.source === 'verified_account_data'
                          ? 'From your verified account'
                          : msg.source === 'faq_knowledge_base'
                            ? 'Twiggy Care Help Guide'
                            : msg.source === 'faq_fallback'
                              ? 'Help Guide (AI fallback)'
                              : 'Twiggy Care AI'}
                      </p>
                    )}

                    <p className="whitespace-pre-line">{msg.text}</p>

                    {msg.issueSummary && (
                      <pre className="mt-2 overflow-x-auto rounded-xl border border-[#E5DFD5] bg-[#FAF8F4] p-2 font-mono text-[10px] text-[#20251F]">
                        {msg.issueSummary}
                      </pre>
                    )}

                    {msg.cards && (
                      <SupportCards
                        cards={msg.cards}
                        onNavigate={closeCarePanel}
                      />
                    )}

                    {msg.actions && msg.actions.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {msg.actions.map((act, aIdx) =>
                          act.guideId ? (
                            <button
                              key={`${msg.id}-act-${aIdx}`}
                              type="button"
                              onClick={() => {
                                if (msg.guide && msg.guide.id === act.guideId) {
                                  startGuide(msg.guide);
                                } else {
                                  router.push(act.href);
                                  closeCarePanel();
                                }
                              }}
                              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-xl border border-[#F3B64C] bg-[#FFF5E2] px-2.5 py-1 text-[11px] font-bold text-[#20251F] transition hover:brightness-95"
                            >
                              <Compass className="h-3.5 w-3.5 text-[#C44517]" aria-hidden="true" />
                              {act.label}
                            </button>
                          ) : (
                            <button
                              key={`${msg.id}-act-${aIdx}`}
                              type="button"
                              onClick={() => {
                                router.push(act.href);
                                closeCarePanel();
                              }}
                              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-xl bg-[#F3EFE7] px-2.5 py-1 text-[11px] font-bold text-[#20251F] transition hover:bg-[#EAE4D8]"
                            >
                              <Sparkles className="h-3 w-3 text-[#214E3A]" aria-hidden="true" />
                              {act.label}
                            </button>
                          )
                        )}
                      </div>
                    )}

                    {msg.failed && (
                      <button
                        type="button"
                        onClick={() => {
                          const lastUser = [...messages]
                            .reverse()
                            .find((m) => m.role === 'user');
                          if (lastUser) void sendQuestion(lastUser.text);
                        }}
                        className="mt-2 inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-[#C44517] hover:underline"
                      >
                        Retry question
                      </button>
                    )}

                    {msg.role === 'assistant' && !msg.failed && (
                      <div className="mt-2 flex items-center justify-between border-t border-[#E5DFD5]/60 pt-1.5 text-[10px] text-[#555952]">
                        <span>Simulated commerce guidance</span>
                        <div className="flex items-center gap-1">
                          {msg.feedback ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#214E3A]">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Thanks
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                aria-label="Mark helpful"
                                onClick={() =>
                                  setMessages((prev) =>
                                    prev.map((m) =>
                                      m.id === msg.id ? { ...m, feedback: 'up' } : m
                                    )
                                  )
                                }
                                className="cursor-pointer rounded p-1 hover:bg-[#FAF8F4] hover:text-[#214E3A]"
                              >
                                <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label="Mark not helpful"
                                onClick={() =>
                                  setMessages((prev) =>
                                    prev.map((m) =>
                                      m.id === msg.id ? { ...m, feedback: 'down' } : m
                                    )
                                  )
                                }
                                className="cursor-pointer rounded p-1 hover:bg-[#FAF8F4] hover:text-[#9F1239]"
                              >
                                <ThumbsDown className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {msg.role === 'assistant' &&
                    msg.suggestions &&
                    msg.suggestions.length > 0 &&
                    msg.id === messages[messages.length - 1]?.id && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {msg.suggestions.slice(0, 3).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => void sendQuestion(s)}
                            className="cursor-pointer rounded-full border border-[#D8D0C3] bg-white px-2.5 py-1 text-[11px] font-medium text-[#20251F] hover:border-[#214E3A]"
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-start" aria-live="polite">
                <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-[#E5DFD5] bg-white px-3.5 py-2.5">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#214E3A]" />
                  <span
                    className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#C44517]"
                    style={{ animationDelay: '120ms' }}
                  />
                  <span
                    className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#F3B64C]"
                    style={{ animationDelay: '240ms' }}
                  />
                  <span className="sr-only">Twiggy Care is typing</span>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="border-t border-[#E5DFD5] bg-white px-3 py-2.5"
          >
            {voiceNote && (
              <p role="status" className="mb-1.5 text-[11px] text-[#9F1239]">
                {voiceNote}
              </p>
            )}
            <div className="flex items-end gap-2">
              {speechSupported && (
                <button
                  type="button"
                  onClick={handleToggleMic}
                  aria-label={listening ? 'Stop voice question' : 'Ask using microphone'}
                  className={`inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition ${
                    listening
                      ? 'border-[#C44517] bg-[#FFF0E8] text-[#C44517] animate-pulse'
                      : 'border-[#E5DFD5] bg-[#FAF8F4] text-[#555952] hover:text-[#20251F]'
                  }`}
                >
                  {listening ? (
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              )}

              <label htmlFor="twiggy-care-input" className="sr-only">
                Ask Twiggy Care a question
              </label>
              <textarea
                ref={inputRef}
                id="twiggy-care-input"
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask a question..."
                className="max-h-24 min-h-[40px] flex-1 resize-none rounded-xl border border-[#D8D0C3] bg-[#FAF8F4] px-3 py-2 text-xs text-[#20251F] placeholder:text-[#6B6F67] focus:border-[#214E3A] focus:bg-white focus:outline-none"
              />

              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send support message"
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#C44517] text-white transition hover:bg-[#A4370F] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
