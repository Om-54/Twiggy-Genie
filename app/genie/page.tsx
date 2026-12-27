'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useChat } from '@ai-sdk/react';
import {
  DefaultChatTransport,
  getToolOrDynamicToolName,
  isTextUIPart,
  isToolUIPart,
  type UIMessage,
} from 'ai';
import {
  ArrowRight,
  History,
  Lock,
  MessageSquarePlus,
  Minus,
  Plus,
  RotateCcw,
  Send,
  ShoppingBag,
  Sparkles,
  Square,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import {
  ToolCallTraceAccordion,
  type ToolTracePart,
} from '@/components/genie/ToolCallTraceAccordion';
import {
  SpeakMessageButton,
  VoiceMicButton,
} from '@/components/genie/VoiceControls';
import { LiveOrderTrackerCard } from '@/components/orders/LiveOrderTrackerCard';
import {
  CartSafetyPassportPanel,
  SafetyPassportBadge,
} from '@/components/safety-passport';
import { SmartRescuePanel } from '@/components/smart-rescue';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { DietaryMark } from '@/components/ui/DietaryMark';
import { UndoToast } from '@/components/ui/UndoToast';
import { Button, buttonVariants, Card, Input } from '@/components/ui/primitives';
import { resolveFoodPhoto } from '@/lib/commerce/food-images';
import { formatAllergenLabel, formatDietLabel } from '@/lib/commerce/formatters';
import type { UserOrderMemory } from '@/lib/commerce/order-memory';
import type {
  CartViewResponse,
  OrderPreviewResponse,
  SearchDishMatch,
} from '@/lib/commerce/types';
import type { SafeRestaurantProjection } from '@/lib/guardrails/sanitizer';
import type { DishRow, ProfileRow } from '@/lib/database/types';
import type { SmartRescueResult } from '@/lib/smart-rescue/types';

interface ConversationSummary {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

interface PersistedMessageRow {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  parts: UIMessage['parts'];
  tool_trace?: Array<{
    step?: number;
    toolName: string;
    input?: unknown;
    output?: unknown;
  }>;
}

const ACTIVE_CONVO_STORAGE_KEY = 'twiggy_genie_active_convo';

const PRIMARY_PROMPTS = [
  'Order something spicy under ₹300 that arrives within 30 minutes',
  'Jain dinner under ₹200 within 15 minutes',
  'Find vegetarian food without peanuts',
  'Recommend highly rated South Indian food',
] as const;

const EXTRA_PROMPTS = [
  'Find Jain food under ₹100 that arrives within 10 minutes',
  'Order my usual',
  'Track my order',
  'Order 10 paneer biryanis for the office',
] as const;

const ACTIVE_TOOL_STATUS_COPY: Record<string, string> = {
  search_restaurants: 'Finding kitchens near you & checking dietary preferences...',
  get_menu: 'Reading kitchen menu & checking listed allergens...',
  add_to_cart: 'Verifying safety checks & updating your cart...',
  view_cart: 'Computing authoritative cart total & delivery ETA...',
  preview_order: 'Checking safety rules & preparing confirmation...',
  place_order: 'Recording your verified simulated order...',
  track_order: 'Checking live delivery milestone...',
  cancel_order: 'Processing cancellation check...',
};

function unwrapStructuredContent(output: unknown): Record<string, unknown> | null {
  if (!output || typeof output !== 'object') return null;
  const obj = output as Record<string, unknown>;
  if (obj.structuredContent && typeof obj.structuredContent === 'object') {
    return obj.structuredContent as Record<string, unknown>;
  }
  return obj;
}

/**
 * Safely renders bold (**text**), inline code (`text`), and line breaks/bullets
 * into clean React nodes without using HTML string injection.
 */
function renderInlineSegments(line: string, keyPrefix: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((segment, idx) => {
    if (segment.startsWith('**') && segment.endsWith('**') && segment.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-bold text-[#20251F]">
          {segment.slice(2, -2)}
        </strong>
      );
    }
    if (segment.startsWith('*') && segment.endsWith('*') && segment.length > 2) {
      return (
        <span key={`${keyPrefix}-i-${idx}`} className="font-semibold text-[#20251F]">
          {segment.slice(1, -1)}
        </span>
      );
    }
    if (segment.startsWith('`') && segment.endsWith('`') && segment.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-[#F3EFE7] px-1.5 py-0.5 font-mono text-[12px] text-[#20251F]"
        >
          {segment.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{segment}</React.Fragment>;
  });
}

function FormattedChatText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((rawLine, lineIdx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          return <div key={`sp-${lineIdx}`} className="h-1" />;
        }
        const bulletMatch = /^[-*•]\s+(.*)$/.exec(trimmed);
        if (bulletMatch) {
          return (
            <div key={`li-${lineIdx}`} className="flex items-start gap-2 pl-1">
              <span
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E85D2A]"
                aria-hidden="true"
              />
              <span className="flex-1">
                {renderInlineSegments(bulletMatch[1] ?? '', `b-${lineIdx}`)}
              </span>
            </div>
          );
        }
        return (
          <p key={`p-${lineIdx}`}>
            {renderInlineSegments(rawLine, `p-${lineIdx}`)}
          </p>
        );
      })}
    </div>
  );
}

function createGenieChatTransport(
  onConversationHeader: (conversationId: string) => void
) {
  return new DefaultChatTransport({
    api: '/api/chat',
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      const serverConvoId = response.headers.get('X-Conversation-Id');
      if (serverConvoId) {
        onConversationHeader(serverConvoId);
      }
      return response;
    },
  });
}

export default function GenieWorkspacePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [cart, setCart] = useState<CartViewResponse | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [persistedTraces, setPersistedTraces] = useState<Record<string, ToolTracePart[]>>({});
  const [inputText, setInputText] = useState('');
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState<string | null>(null);
  const [localDemoNoGemini, setLocalDemoNoGemini] = useState(false);
  const [budgetOverrideCandidate, setBudgetOverrideCandidate] = useState<string | null>(null);
  const [replacePrompt, setReplacePrompt] = useState<{
    dishId: string;
    dishName: string;
  } | null>(null);
  const [undoToast, setUndoToast] = useState<{
    dishId: string;
    dishName: string;
    quantity: number;
  } | null>(null);
  const [orderMemory, setOrderMemory] = useState<UserOrderMemory | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [showMorePrompts, setShowMorePrompts] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const persistActiveConvoId = useCallback((id: string | null) => {
    setActiveConversationId(id);
    if (typeof window !== 'undefined') {
      if (id) {
        window.sessionStorage.setItem(ACTIVE_CONVO_STORAGE_KEY, id);
      } else {
        window.sessionStorage.removeItem(ACTIVE_CONVO_STORAGE_KEY);
      }
    }
  }, []);

  const loadCart = useCallback(async () => {
    try {
      const res = await fetch('/api/cart');
      const json = await res.json();
      if (res.ok && json.ok) {
        setCart(json as CartViewResponse);
      }
    } catch {
      // Ignore transient load failures
    }
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const res = await fetch('/api/conversations');
      const json = await res.json();
      if (res.ok && json.ok && Array.isArray(json.conversations)) {
        setConversations(json.conversations);
      }
    } catch {
      // Ignore
    }
  }, []);

  const [transport] = useState(() =>
    createGenieChatTransport((serverConvoId) => {
      persistActiveConvoId(serverConvoId);
      void loadConversations();
    })
  );

  const { messages, setMessages, sendMessage, status, stop, error } = useChat({
    transport,
    onFinish: () => {
      void loadCart();
      void loadConversations();
    },
  });

  const hydrateMessagesFromRows = useCallback(
    (rows: PersistedMessageRow[]) => {
      const tracesMap: Record<string, ToolTracePart[]> = {};
      const uiMsgs: UIMessage[] = rows.map((row) => {
        if (Array.isArray(row.tool_trace) && row.tool_trace.length > 0) {
          tracesMap[row.id] = row.tool_trace.map((t) => ({
            toolName: t.toolName,
            input: t.input,
            output: t.output,
            state: 'output-available',
          }));
        }
        return {
          id: row.id,
          role: row.role,
          parts:
            Array.isArray(row.parts) && row.parts.length > 0
              ? row.parts
              : [{ type: 'text', text: row.content }],
        };
      });

      setPersistedTraces(tracesMap);
      setMessages(uiMsgs);
    },
    [setMessages]
  );

  const selectConversation = useCallback(
    async (convoId: string) => {
      setMobileHistoryOpen(false);
      const res = await fetch(`/api/conversations/${encodeURIComponent(convoId)}`);
      const json = await res.json();
      if (!res.ok || !json.ok) {
        if (res.status === 404 || res.status === 403 || res.status === 401) {
          persistActiveConvoId(null);
        }
        return;
      }

      persistActiveConvoId(convoId);
      hydrateMessagesFromRows((json.messages ?? []) as PersistedMessageRow[]);
    },
    [hydrateMessagesFromRows, persistActiveConvoId]
  );

  useEffect(() => {
    let active = true;

    fetch('/api/profile')
      .then((res) => res.json())
      .then((json) => {
        if (active && json.ok && json.profile) setProfile(json.profile as ProfileRow);
      })
      .catch(() => {});

    fetch('/api/cart')
      .then((res) => res.json())
      .then((json) => {
        if (active && json.ok) setCart(json as CartViewResponse);
      })
      .catch(() => {});

    fetch('/api/health')
      .then((res) => res.json())
      .then((json) => {
        if (active && json.local_preview && !json.gemini_configured) {
          setLocalDemoNoGemini(true);
        }
      })
      .catch(() => {});

    fetch('/api/orders/usual')
      .then((res) => res.json())
      .then((json) => {
        if (active && json.ok) setOrderMemory(json as UserOrderMemory);
      })
      .catch(() => {});

    const storedId =
      typeof window !== 'undefined'
        ? window.sessionStorage.getItem(ACTIVE_CONVO_STORAGE_KEY)
        : null;
    if (storedId) {
      fetch(`/api/conversations/${encodeURIComponent(storedId)}`)
        .then(async (res) => ({ status: res.status, ok: res.ok, json: await res.json().catch(() => null) }))
        .then(({ status, ok, json }) => {
          if (!active) return;
          if (!ok || !json?.ok) {
            if (status === 404 || status === 403 || status === 401) {
              persistActiveConvoId(null);
            }
            return;
          }
          persistActiveConvoId(storedId);
          hydrateMessagesFromRows((json.messages ?? []) as PersistedMessageRow[]);
        })
        .catch(() => {});
    }

    fetch('/api/conversations')
      .then((res) => res.json())
      .then((json) => {
        if (active && json.ok && Array.isArray(json.conversations)) {
          setConversations(json.conversations);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [hydrateMessagesFromRows, persistActiveConvoId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rafId = requestAnimationFrame(() => {
      const draft = new URLSearchParams(window.location.search).get('draft')?.trim();
      if (draft) {
        setInputText(draft.slice(0, 240));
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  const isBusy = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, status]);

  async function submitPrompt(text: string) {
    const clean = text.trim();
    if (!clean || isBusy) return;
    setLastPrompt(clean);
    setInputText('');
    await sendMessage(
      { text: clean },
      {
        body: {
          ...(activeConversationId ? { conversationId: activeConversationId } : {}),
        },
      }
    );
  }

  function startNewConversation() {
    persistActiveConvoId(null);
    setPersistedTraces({});
    setMessages([]);
    setMobileHistoryOpen(false);
  }

  async function handleCartMutation(
    action: 'add' | 'set_quantity' | 'remove',
    dishId: string,
    quantity: number,
    options?: {
      replace_cart?: boolean;
      approve_budget_override?: boolean;
      dishName?: string;
      previousQty?: number;
      skipUndo?: boolean;
    }
  ) {
    setBusyDishId(dishId);
    setCartNotice(null);
    setBudgetOverrideCandidate(null);
    try {
      const res = await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          dish_id: dishId,
          quantity,
          replace_cart: options?.replace_cart ?? false,
          approve_budget_override: options?.approve_budget_override ?? false,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        if (json.error_code === 'CART_CHANGED') {
          setReplacePrompt({
            dishId,
            dishName: options?.dishName ?? dishId,
          });
          setCartNotice(null);
          return;
        }
        setCartNotice(json.message ?? 'Cart update blocked by Safety Guardrails.');
        if (json.error_code === 'BUDGET_EXCEEDED') {
          setBudgetOverrideCandidate(dishId);
        }
        return;
      }
      setReplacePrompt(null);
      setCart(json as CartViewResponse);
      if (
        (action === 'remove' || quantity === 0) &&
        !options?.skipUndo &&
        options?.previousQty &&
        options.previousQty > 0
      ) {
        setUndoToast({
          dishId,
          dishName: options.dishName ?? dishId,
          quantity: options.previousQty,
        });
      }
    } finally {
      setBusyDishId(null);
    }
  }

  // Determine accurate live tool status message during streaming
  const activeBusyLabel = (() => {
    const lastMsg = messages[messages.length - 1];
    if (lastMsg && lastMsg.role === 'assistant') {
      const activeTool = [...lastMsg.parts]
        .reverse()
        .find(
          (p) =>
            isToolUIPart(p) &&
            p.state !== 'output-available' &&
            p.state !== 'output-error'
        );
      if (activeTool && isToolUIPart(activeTool)) {
        const tName = getToolOrDynamicToolName(activeTool);
        return (
          ACTIVE_TOOL_STATUS_COPY[tName] ??
          'Validating menus & Safety Passports...'
        );
      }
    }
    return 'Finding restaurants near you & validating Safety Passports...';
  })();

  const cartItemCount = cart?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#FAF8F4]">
      <AppHeader cartCountOverride={cart ? cartItemCount : undefined} />

      {/* Viewport-locked 3-column Genie Workspace spanning desktop cleanly */}
      <div className="grid min-h-0 w-full flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[270px_minmax(0,1fr)_380px]">
        {/* Left Navigation & History Rail */}
        <aside
          aria-label="Conversations and Safety Profile"
          className={`${
            mobileHistoryOpen ? 'fixed inset-y-16 left-0 z-30 w-72 shadow-xl' : 'hidden'
          } flex min-h-0 flex-col border-r border-[#E5DFD5] bg-[#F3EFE7] p-4 lg:static lg:flex`}
        >
          <div className="flex items-center justify-between lg:hidden">
            <span className="font-display text-sm font-bold text-[#20251F]">
              Past Chats
            </span>
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(false)}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg hover:bg-[#EAE4D8]"
              aria-label="Close history"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <Button onClick={startNewConversation} className="mt-2 w-full lg:mt-0">
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            New Genie Chat
          </Button>

          {/* Active Safety Profile Card */}
          {profile && (
            <div className="mt-4 rounded-2xl border border-[#E5DFD5] bg-white p-3.5 text-xs shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-[#214E3A]">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Active Safety Profile
                </span>
                <Link
                  href="/profile"
                  className="font-bold text-[#B84014] hover:underline"
                >
                  Edit
                </Link>
              </div>
              <p className="mt-2 font-semibold text-[#20251F]">
                {profile.city} • {formatDietLabel(profile.diet)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#555952]">
                Avoid:{' '}
                {profile.allergens.length > 0
                  ? profile.allergens.map(formatAllergenLabel).join(', ')
                  : 'No allergens listed'}
              </p>
              {profile.default_budget != null && (
                <p className="mt-1 font-mono text-[11px] font-semibold text-[#20251F] tabular-nums">
                  Budget: ≤ ₹{profile.default_budget}
                </p>
              )}
            </div>
          )}

          {orderMemory?.hasHistory && orderMemory.safeUsualDishes[0] && (
            <div className="mt-3 rounded-2xl border border-[#F3B64C] bg-[#FFF5E2] p-3 text-xs">
              <p className="font-bold text-[#20251F]">Your Usual Favorite</p>
              <p className="mt-1 font-semibold text-[#20251F]">
                {orderMemory.safeUsualDishes[0].dishName}
              </p>
              <p className="text-[11px] text-[#555952]">
                {orderMemory.safeUsualDishes[0].restaurantName} • ₹
                {orderMemory.safeUsualDishes[0].currentPriceRupees}
              </p>
              <button
                type="button"
                onClick={() => void submitPrompt('Order my usual')}
                className="mt-2 cursor-pointer text-[11px] font-bold text-[#B84014] hover:underline"
              >
                Reorder My Usual →
              </button>
            </div>
          )}

          {/* Thread list */}
          <div className="mt-5 min-h-0 flex-1 overflow-y-auto">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#555952]">
              Recent Chats
            </p>
            {conversations.length === 0 ? (
              <p className="text-xs text-[#555952]">No saved chats yet.</p>
            ) : (
              <div className="space-y-1">
                {conversations.map((c) => {
                  const active = c.id === activeConversationId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => selectConversation(c.id)}
                      className={`min-h-[38px] w-full cursor-pointer truncate rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                        active
                          ? 'bg-[#20251F] text-[#FAF8F4]'
                          : 'text-[#20251F] hover:bg-[#EAE4D8]'
                      }`}
                    >
                      {c.title}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-4 space-y-1 border-t border-[#E5DFD5] pt-3 text-xs">
            <Link
              href="/restaurants"
              className="block rounded-lg px-2.5 py-2 font-semibold text-[#555952] hover:bg-[#EAE4D8] hover:text-[#20251F]"
            >
              Explore Kitchens
            </Link>
            <Link
              href="/orders"
              className="block rounded-lg px-2.5 py-2 font-semibold text-[#555952] hover:bg-[#EAE4D8] hover:text-[#20251F]"
            >
              Order History
            </Link>
            <Link
              href="/profile"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold text-[#555952] hover:bg-[#EAE4D8] hover:text-[#20251F]"
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Safety Profile
            </Link>
          </div>
        </aside>

        {/* Center Semantic Main: Sticky Subheader + Scrollable Thread + Always-Visible Pinned Composer */}
        <main className="flex min-h-0 flex-col bg-[#FAF8F4]">
          {/* Compact Single-Row Sub-header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E5DFD5] bg-white/90 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="shrink-0 lg:hidden"
                onClick={() => setMobileHistoryOpen(true)}
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xs:inline">History</span>
              </Button>
              <div className="min-w-0">
                <h1 className="flex flex-wrap items-center gap-1.5 font-display text-sm font-extrabold text-[#20251F] sm:text-base">
                  <Sparkles className="h-4 w-4 shrink-0 text-[#E85D2A]" aria-hidden="true" />
                  <span className="truncate">Twiggy Genie Assistant</span>
                  {localDemoNoGemini && (
                    <span className="rounded-full border border-[#F3B64C] bg-[#FFF5E2] px-2 py-0.5 text-[10px] font-bold text-[#20251F]">
                      Local Demo Mode — Gemini API not connected
                    </span>
                  )}
                </h1>
                <p className="hidden truncate text-[11px] text-[#555952] sm:block">
                  Every dish checked deterministically via live kitchen tools (
                  <code className="font-mono">/mcp</code>)
                </p>
              </div>
            </div>

            <Button
              variant="forest"
              size="sm"
              className="shrink-0 lg:hidden"
              onClick={() => setMobileCartOpen(true)}
            >
              <ShoppingBag className="h-3.5 w-3.5 text-[#F3B64C]" aria-hidden="true" />
              Cart ({cartItemCount}) • ₹{cart?.totalRupees ?? 0}
            </Button>
          </div>

          {/* Independently Scrollable Message Stream */}
          <div
            ref={chatScrollRef}
            className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pt-5 pb-16 sm:px-6 sm:pb-6"
            aria-live="polite"
          >
            {messages.length === 0 ? (
              <div className="mx-auto max-w-2xl py-2 text-center sm:py-6 animate-fade-in">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFF0E8] text-[#E85D2A]">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="mt-3 font-display text-xl font-extrabold text-[#20251F]">
                  What can Genie order safely for you today?
                </h2>
                <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-[#555952] sm:text-sm">
                  Type naturally in English or Hinglish. Genie filters your diet &amp; allergies,
                  shows clear trade-offs when budgets are tight, and confirms every rupee first.
                </p>

                <div className="mt-5 grid gap-2 sm:grid-cols-2">
                  {PRIMARY_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => submitPrompt(prompt)}
                      className="min-h-[44px] cursor-pointer rounded-xl border border-[#E5DFD5] bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-[#20251F] transition hover:border-[#E85D2A] hover:bg-[#FFF0E8]/60"
                    >
                      “{prompt}”
                    </button>
                  ))}
                </div>

                {showMorePrompts ? (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {EXTRA_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => submitPrompt(prompt)}
                        className="min-h-[44px] cursor-pointer rounded-xl border border-[#E5DFD5] bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-[#20251F] transition hover:border-[#E85D2A] hover:bg-[#FFF0E8]/60"
                      >
                        “{prompt}”
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowMorePrompts(true)}
                    className="mt-3 cursor-pointer text-xs font-bold text-[#B84014] hover:underline"
                  >
                    + More ordering ideas &amp; Smart Rescue demos
                  </button>
                )}
              </div>
            ) : (
              messages.map((msg) => {
                const textParts = msg.parts
                  .filter((p) => isTextUIPart(p))
                  .map((p) => p.text)
                  .join('\n');

                const liveToolParts: ToolTracePart[] = [];
                const smartRescues: SmartRescueResult[] = [];
                const candidateDishesMap = new Map<string, SearchDishMatch>();
                const previews: OrderPreviewResponse[] = [];
                const placedOrders: Array<{
                  id: string;
                  restaurantName: string;
                  total: number;
                  status: string;
                }> = [];

                for (const part of msg.parts) {
                  if (isToolUIPart(part)) {
                    const toolName = getToolOrDynamicToolName(part);
                    const rawOut = 'output' in part ? part.output : undefined;
                    liveToolParts.push({
                      toolCallId: part.toolCallId,
                      toolName,
                      state: part.state,
                      input: 'input' in part ? part.input : undefined,
                      output: rawOut,
                      errorText: 'errorText' in part ? part.errorText : undefined,
                    });

                    const sc = unwrapStructuredContent(rawOut);
                    if (sc) {
                      if (sc.smartRescue && typeof sc.smartRescue === 'object') {
                        smartRescues.push(sc.smartRescue as SmartRescueResult);
                      }
                      if (
                        sc.details &&
                        typeof sc.details === 'object' &&
                        (sc.details as Record<string, unknown>).smartRescue
                      ) {
                        smartRescues.push(
                          (sc.details as Record<string, unknown>)
                            .smartRescue as SmartRescueResult
                        );
                      }
                      if (Array.isArray(sc.topMatchingDishes)) {
                        for (const item of sc.topMatchingDishes as SearchDishMatch[]) {
                          if (item?.dish?.id && !candidateDishesMap.has(item.dish.id)) {
                            candidateDishesMap.set(item.dish.id, item);
                          }
                        }
                      }
                      if (Array.isArray(sc.restaurants)) {
                        for (const r of sc.restaurants as Array<{
                          sampleCompatibleDishes?: SearchDishMatch[];
                        }>) {
                          for (const sample of r.sampleCompatibleDishes ?? []) {
                            if (
                              sample?.dish?.id &&
                              !candidateDishesMap.has(sample.dish.id)
                            ) {
                              candidateDishesMap.set(sample.dish.id, sample);
                            }
                          }
                        }
                      }
                      if (
                        Array.isArray(sc.dishes) &&
                        sc.restaurant &&
                        typeof sc.restaurant === 'object'
                      ) {
                        const restProj = sc.restaurant as SafeRestaurantProjection;
                        for (const entry of sc.dishes as Array<{
                          dish: DishRow;
                          safetyPassport: SearchDishMatch['safetyPassport'];
                        }>) {
                          if (
                            entry?.dish?.id &&
                            entry.safetyPassport?.isOrderable &&
                            !candidateDishesMap.has(entry.dish.id)
                          ) {
                            candidateDishesMap.set(entry.dish.id, {
                              dish: entry.dish,
                              restaurant: restProj,
                              safetyPassport: entry.safetyPassport,
                            });
                          }
                        }
                      }
                      if (typeof sc.confirmation_id === 'string') {
                        previews.push(sc as unknown as OrderPreviewResponse);
                      }
                      if (sc.order && typeof sc.order === 'object') {
                        const o = sc.order as Record<string, unknown>;
                        if (typeof o.id === 'string') {
                          placedOrders.push({
                            id: o.id,
                            restaurantName: String(o.restaurant_name ?? ''),
                            total: Number(o.total_rupees ?? 0),
                            status: String(sc.effectiveStatus ?? o.status ?? 'PLACED'),
                          });
                        }
                      }
                    }
                  }
                }

                // Align clickable dish cards with items mentioned in assistant's text first
                const lowerReply = textParts.toLowerCase();
                const allCandidates = [...candidateDishesMap.values()];
                allCandidates.sort((a, b) => {
                  const aMention =
                    lowerReply.includes(a.dish.id.toLowerCase()) ||
                    lowerReply.includes(a.dish.name.toLowerCase())
                      ? 1
                      : 0;
                  const bMention =
                    lowerReply.includes(b.dish.id.toLowerCase()) ||
                    lowerReply.includes(b.dish.name.toLowerCase())
                      ? 1
                      : 0;
                  return bMention - aMention;
                });

                const currentCartRestaurantId = cart?.restaurant?.id ?? null;
                const matchedDishes = allCandidates
                  .filter(
                    (c) =>
                      !currentCartRestaurantId ||
                      c.restaurant.id === currentCartRestaurantId ||
                      lowerReply.includes(c.dish.id.toLowerCase()) ||
                      lowerReply.includes(c.dish.name.toLowerCase())
                  )
                  .slice(0, 3);

                const traceParts =
                  liveToolParts.length > 0
                    ? liveToolParts
                    : persistedTraces[msg.id] ?? [];

                const isUser = msg.role === 'user';

                const isLastMessage = msg === messages[messages.length - 1];
                const isActivelyStreamingMsg = !isUser && isBusy && isLastMessage;
                const msgMeta =
                  'metadata' in msg && msg.metadata && typeof msg.metadata === 'object'
                    ? (msg.metadata as Record<string, unknown>)
                    : null;
                const msgLatencyMs =
                  msgMeta && typeof msgMeta.latencyMs === 'number' ? msgMeta.latencyMs : undefined;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-3xl rounded-2xl px-4 py-3 text-sm ${
                        isUser
                          ? 'bg-[#20251F] text-[#FAF8F4] shadow-2xs'
                          : 'w-full border border-[#E5DFD5] bg-white text-[#20251F] shadow-2xs'
                      }`}
                    >
                      {!isUser && (
                        <ToolCallTraceAccordion parts={traceParts} latencyMs={msgLatencyMs} />
                      )}

                      {textParts &&
                        (isUser ? (
                          <div className="whitespace-pre-wrap leading-relaxed">
                            {textParts}
                          </div>
                        ) : (
                          <FormattedChatText text={textParts} />
                        ))}

                      {/* Inline Dish Recommendation Cards (aligned with response & culinary photo) */}
                      {!isUser && matchedDishes.length > 0 && (
                        <div className="mt-3.5 grid gap-3">
                          {matchedDishes.map((m, idx) => {
                            const photo = resolveFoodPhoto({
                              dishName: m.dish.name,
                              cuisine: m.restaurant.cuisine,
                              vegType: m.dish.veg_type,
                              seedIndex: idx,
                            });
                            return (
                              <div
                                key={m.dish.id}
                                className="rounded-2xl border border-[#E5DFD5] bg-[#FAF8F4] p-3"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="flex min-w-0 flex-1 items-start gap-3">
                                    <div className="relative h-14 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E5DFD5] bg-[#EFEAE0]">
                                      <Image
                                        src={photo.src}
                                        alt={photo.alt}
                                        fill
                                        sizes="64px"
                                        className="object-cover"
                                      />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5">
                                        <DietaryMark
                                          vegType={m.dish.veg_type}
                                          jainFriendly={m.dish.jain_friendly}
                                        />
                                        <p className="truncate font-display text-sm font-bold text-[#20251F]">
                                          {m.dish.name}
                                        </p>
                                      </div>
                                      <p className="mt-0.5 truncate text-xs text-[#555952]">
                                        {m.restaurant.name} • {m.restaurant.cuisine} •{' '}
                                        <span className="font-mono text-[11px]">
                                          {m.dish.id}
                                        </span>
                                      </p>
                                    </div>
                                  </div>

                                  <Button
                                    size="sm"
                                    disabled={busyDishId === m.dish.id}
                                    onClick={() =>
                                      handleCartMutation('add', m.dish.id, 1, {
                                        dishName: m.dish.name,
                                      })
                                    }
                                  >
                                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    Add ₹{m.dish.price}
                                  </Button>
                                </div>
                                <div className="mt-2.5">
                                  <SafetyPassportBadge
                                    passport={m.safetyPassport}
                                    compact
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Inline Smart Rescue Panels (compact=true prevents overflowing columns) */}
                      {!isUser &&
                        smartRescues.map((sr, i) => (
                          <div key={i} className="mt-3.5">
                            <SmartRescuePanel
                              rescue={sr}
                              compact
                              busyDishId={busyDishId}
                              onSelectDish={(dishId) =>
                                handleCartMutation('add', dishId, 1, {
                                  replace_cart: true,
                                  dishName:
                                    sr.alternatives.find((a) => a.dishId === dishId)
                                      ?.dishName ?? dishId,
                                })
                              }
                              onUpdateFilter={(reply) => {
                                if (reply.dishId) {
                                  void submitPrompt(
                                    `I approve option ${reply.dishId} (${reply.label}). Please add it to my cart.`
                                  );
                                } else {
                                  void submitPrompt(reply.label);
                                }
                              }}
                            />
                          </div>
                        ))}

                      {/* Inline Order Preview CTA (styled Link, zero nested <button>) */}
                      {!isUser &&
                        previews.map((prev, i) => (
                          <div
                            key={i}
                            className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F3B64C] bg-[#FFF5E2] p-3.5 text-xs"
                          >
                            <div>
                              <p className="font-bold text-[#20251F]">
                                Order Preview Ready • ₹{prev.total_rupees}
                                {prev.requires_second_confirm
                                  ? ' (Extra High-Value Check > ₹2,000)'
                                  : ''}
                              </p>
                              <p className="text-[#555952]">
                                {prev.restaurant.name} • ETA {prev.eta_minutes} min
                              </p>
                            </div>
                            <Link
                              href="/checkout"
                              className={buttonVariants({ variant: 'primary', size: 'sm' })}
                            >
                              Review &amp; Confirm
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          </div>
                        ))}

                      {/* Inline Placed Order Card with Live SSE Status Push */}
                      {!isUser &&
                        placedOrders.map((ord) => (
                          <LiveOrderTrackerCard
                            key={ord.id}
                            orderId={ord.id}
                            restaurantName={ord.restaurantName}
                            totalRupees={ord.total}
                            initialStatus={ord.status}
                          />
                        ))}

                      {!isUser && textParts && !isActivelyStreamingMsg && (
                        <div className="mt-2.5 flex justify-start">
                          <SpeakMessageButton text={textParts} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isBusy && (
              <div
                role="status"
                className="flex items-center gap-2.5 rounded-2xl border border-[#E5DFD5] bg-white px-4 py-2.5 text-xs font-semibold text-[#20251F] shadow-2xs animate-fade-in"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[#E85D2A]"
                  aria-hidden="true"
                />
                <span>{activeBusyLabel}</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#FECDD3] bg-[#FFE4E6] px-4 py-3 text-xs font-semibold text-[#9F1239]"
              >
                <span>{error.message || 'Unable to reach Genie AI right now.'}</span>
                {lastPrompt && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void submitPrompt(lastPrompt)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Retry Request
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Always-Visible Pinned Composer */}
          <div className="shrink-0 border-t border-[#E5DFD5] bg-white p-3 sm:px-5 sm:py-3.5">
            <form
              data-care-target="genie-composer"
              onSubmit={(e) => {
                e.preventDefault();
                void submitPrompt(inputText);
              }}
              className="flex items-center gap-2"
            >
              <VoiceMicButton
                disabled={isBusy}
                onTranscript={(spoken) => setInputText(spoken)}
              />
              <Input
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Ask Genie (spicy veg <₹300)..."
                aria-label="Message Twiggy Genie"
              />
              {isBusy ? (
                <Button type="button" variant="danger" onClick={() => stop()}>
                  <Square className="h-4 w-4" aria-hidden="true" />
                  Stop
                </Button>
              ) : (
                <Button type="submit" disabled={!inputText.trim()}>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Send
                </Button>
              )}
            </form>
          </div>
        </main>

        {/* Right Live Cart & Safety Passport Panel */}
        <aside
          aria-label="Live Cart"
          className={`${
            mobileCartOpen
              ? 'fixed inset-y-16 right-0 z-30 w-full max-w-sm shadow-2xl'
              : 'hidden'
          } flex min-h-0 flex-col border-l border-[#E5DFD5] bg-white p-4 lg:static lg:flex`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[#EFEAE0] pb-3">
            <h2 className="flex items-center gap-1.5 font-display text-base font-bold text-[#20251F]">
              <ShoppingBag className="h-4 w-4 text-[#E85D2A]" aria-hidden="true" />
              Live Cart ({cartItemCount})
            </h2>
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg hover:bg-[#F3EFE7] lg:hidden"
              aria-label="Close cart drawer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {cartNotice && (
            <div className="mt-3 shrink-0 space-y-2 rounded-2xl border border-[#FECDD3] bg-[#FFE4E6] px-3 py-2.5 text-xs text-[#9F1239]">
              <p className="font-medium">{cartNotice}</p>
              {budgetOverrideCandidate && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    handleCartMutation('add', budgetOverrideCandidate, 1, {
                      replace_cart: true,
                      approve_budget_override: true,
                    })
                  }
                >
                  Approve Budget Increase &amp; Add
                </Button>
              )}
            </div>
          )}

          <div className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
            {cart && cart.items.length > 0 ? (
              <>
                {cart.items.map((item) => (
                  <Card key={item.cartItemId} className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <DietaryMark
                            vegType={item.dish.veg_type}
                            jainFriendly={item.dish.jain_friendly}
                          />
                          <p className="truncate text-xs font-bold text-[#20251F]">
                            {item.dish.name}
                          </p>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-[#555952]">
                          {item.dish.id} • ₹{item.unitPriceRupees}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#20251F]">
                        ₹{item.lineTotalRupees}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-xl border border-[#E5DFD5] bg-[#FAF8F4]">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.dish.name}`}
                          disabled={busyDishId === item.dish.id}
                          onClick={() =>
                            handleCartMutation('set_quantity', item.dish.id, item.quantity - 1, {
                              dishName: item.dish.name,
                              previousQty: item.quantity,
                            })
                          }
                          className="inline-flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center hover:text-[#E85D2A] disabled:opacity-50"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="px-2 font-mono text-xs font-bold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.dish.name}`}
                          disabled={busyDishId === item.dish.id}
                          onClick={() =>
                            handleCartMutation('set_quantity', item.dish.id, item.quantity + 1, {
                              dishName: item.dish.name,
                            })
                          }
                          className="inline-flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center hover:text-[#E85D2A] disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove ${item.dish.name}`}
                        disabled={busyDishId === item.dish.id}
                        onClick={() =>
                          handleCartMutation('remove', item.dish.id, 0, {
                            dishName: item.dish.name,
                            previousQty: item.quantity,
                          })
                        }
                        className="inline-flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center rounded-xl text-[#9F1239] hover:bg-[#FFE4E6]/60 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </Card>
                ))}

                <CartSafetyPassportPanel
                  passport={cart.cartSafetyPassport}
                  onRefresh={loadCart}
                />
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#D8D0C3] bg-[#FAF8F4] p-6 text-center text-xs text-[#555952]">
                <p className="font-semibold text-[#20251F]">No items in cart yet</p>
                <p className="mt-1">
                  Tell Genie what you&apos;d like to eat, or add dishes from recommendation cards.
                </p>
              </div>
            )}
          </div>

          <div className="mt-3 shrink-0 border-t border-[#E5DFD5] pt-3">
            <Button
              className="w-full"
              disabled={
                !cart ||
                cart.items.length === 0 ||
                !cart.cartSafetyPassport.isCheckoutAllowed
              }
              onClick={() => router.push('/checkout')}
            >
              Review &amp; Preview Order
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </aside>
      </div>

      {/* Cross-Restaurant Replacement Sheet */}
      <BottomSheet
        open={Boolean(replacePrompt)}
        onClose={() => setReplacePrompt(null)}
        title="Replace items in your cart?"
        subtitle={
          cart?.restaurant?.name
            ? `Currently ordering from ${cart.restaurant.name}`
            : 'Single-kitchen order policy'
        }
      >
        <p className="text-sm text-[#555952]">
          Orders stay scoped to one kitchen at a time. Replace your current items with{' '}
          <strong className="text-[#20251F]">{replacePrompt?.dishName}</strong>?
        </p>
        <div className="mt-5 flex gap-2.5">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => setReplacePrompt(null)}
          >
            Keep Current Cart
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            disabled={!replacePrompt || busyDishId === replacePrompt.dishId}
            onClick={() =>
              replacePrompt &&
              handleCartMutation('add', replacePrompt.dishId, 1, {
                replace_cart: true,
                dishName: replacePrompt.dishName,
              })
            }
          >
            Replace Cart &amp; Add
          </Button>
        </div>
      </BottomSheet>

      <UndoToast
        visible={Boolean(undoToast)}
        message={undoToast ? `Removed ${undoToast.dishName}` : ''}
        busy={Boolean(undoToast && busyDishId === undoToast.dishId)}
        onDismiss={() => setUndoToast(null)}
        onUndo={() => {
          if (!undoToast) return;
          const restore = undoToast;
          setUndoToast(null);
          void handleCartMutation('add', restore.dishId, restore.quantity, {
            dishName: restore.dishName,
            skipUndo: true,
          });
        }}
      />
    </div>
  );
}
