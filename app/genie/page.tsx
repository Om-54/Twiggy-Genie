'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { Button, Card, Input } from '@/components/ui/primitives';
import type { UserOrderMemory } from '@/lib/commerce/order-memory';
import type {
  CartViewResponse,
  OrderPreviewResponse,
  SearchDishMatch,
} from '@/lib/commerce/types';
import type { ProfileRow } from '@/lib/database/types';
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

const SUGGESTED_PROMPTS = [
  'Order something spicy under ₹300 that arrives within 30 minutes',
  'Jain dinner under ₹200 within 15 minutes',
  'Find vegetarian food without peanuts',
  'Recommend highly rated South Indian food',
  'Order my usual',
  'Track my order',
  'Find Jain food under ₹100 that arrives within 10 minutes',
  'Order 10 paneer biryanis for the office',
] as const;

function unwrapStructuredContent(output: unknown): Record<string, unknown> | null {
  if (!output || typeof output !== 'object') return null;
  const obj = output as Record<string, unknown>;
  if (obj.structuredContent && typeof obj.structuredContent === 'object') {
    return obj.structuredContent as Record<string, unknown>;
  }
  return obj;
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
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState<string | null>(null);
  const [localDemoNoGemini, setLocalDemoNoGemini] = useState(false);
  const [budgetOverrideCandidate, setBudgetOverrideCandidate] = useState<string | null>(null);
  const [orderMemory, setOrderMemory] = useState<UserOrderMemory | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);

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
        if (active && json.ok) {
          setOrderMemory(json as UserOrderMemory);
        }
      })
      .catch(() => {});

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
  }, []);

  const [transport] = useState(() =>
    createGenieChatTransport((serverConvoId) => {
      setActiveConversationId((prev) => {
        if (prev !== serverConvoId) {
          void loadConversations();
          return serverConvoId;
        }
        return prev;
      });
    })
  );

  const { messages, setMessages, sendMessage, status, stop, error } = useChat({
    transport,
    onFinish: () => {
      void loadCart();
      void loadConversations();
    },
  });

  const isBusy = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, status]);

  async function submitPrompt(text: string) {
    const clean = text.trim();
    if (!clean || isBusy) return;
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
    setActiveConversationId(null);
    setPersistedTraces({});
    setMessages([]);
    setMobileHistoryOpen(false);
  }

  async function selectConversation(convoId: string) {
    setMobileHistoryOpen(false);
    const res = await fetch(`/api/conversations/${encodeURIComponent(convoId)}`);
    const json = await res.json();
    if (!res.ok || !json.ok) return;

    setActiveConversationId(convoId);
    const rows = (json.messages ?? []) as PersistedMessageRow[];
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
  }

  async function handleCartMutation(
    action: 'add' | 'set_quantity' | 'remove',
    dishId: string,
    quantity: number,
    options?: { replace_cart?: boolean; approve_budget_override?: boolean }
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
        setCartNotice(json.message ?? 'Cart update blocked by Safety Guardrails.');
        if (json.error_code === 'BUDGET_EXCEEDED') {
          setBudgetOverrideCandidate(dishId);
        }
        return;
      }
      setCart(json as CartViewResponse);
    } finally {
      setBusyDishId(null);
    }
  }

  const cartItemCount = cart?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#FFFBF5]">
      <AppHeader cartCount={cartItemCount} />

      {/* Main 3-column Genie Workspace */}
      <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 lg:grid-cols-[260px_1fr_360px]">
        {/* Left Navigation & History Rail */}
        <aside
          className={`${
            mobileHistoryOpen ? 'fixed inset-y-16 left-0 z-30 w-72 shadow-xl' : 'hidden'
          } flex flex-col border-r border-[#E7E0D6] bg-[#F7F3EC] p-4 lg:static lg:flex`}
        >
          <div className="flex items-center justify-between lg:hidden">
            <span className="font-display text-sm font-bold">Conversations</span>
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(false)}
              className="cursor-pointer rounded-lg p-1 hover:bg-[#EDE6DA]"
              aria-label="Close history"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <Button onClick={startNewConversation} className="mt-2 w-full lg:mt-0">
            <MessageSquarePlus className="h-4 w-4" />
            New Genie Order
          </Button>

          {/* Active Safety Profile Card */}
          {profile && (
            <div className="mt-4 rounded-xl border border-[#E7E0D6] bg-white p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 font-semibold text-[#1C1917]">
                  <Lock className="h-3 w-3 text-[#EA580C]" />
                  Active Safety Profile
                </span>
                <Link href="/profile" className="font-semibold text-[#EA580C] hover:underline">
                  Edit
                </Link>
              </div>
              <p className="mt-1.5 font-medium text-[#1C1917]">
                {profile.city} • {profile.diet}
              </p>
              <p className="mt-0.5 text-[11px] text-[#57534E]">
                Allergens:{' '}
                {profile.allergens.length > 0 ? profile.allergens.join(', ') : 'None'}
              </p>
              {profile.default_budget != null && (
                <p className="mt-0.5 font-mono text-[11px] text-[#57534E]">
                  Budget: ≤ ₹{profile.default_budget}
                </p>
              )}
            </div>
          )}

          {orderMemory?.hasHistory && orderMemory.safeUsualDishes[0] && (
            <div className="mt-3 rounded-xl border border-[#FED7AA] bg-[#FFF0E5]/60 p-3 text-xs">
              <p className="font-semibold text-[#9A3412]">Your Usual (From Past Orders)</p>
              <p className="mt-1 font-medium text-[#1C1917]">
                {orderMemory.safeUsualDishes[0].dishName}
              </p>
              <p className="text-[11px] text-[#57534E]">
                {orderMemory.safeUsualDishes[0].restaurantName} • ₹
                {orderMemory.safeUsualDishes[0].currentPriceRupees} ({orderMemory.totalOrders} past
                order{orderMemory.totalOrders > 1 ? 's' : ''})
              </p>
              <button
                type="button"
                onClick={() => void submitPrompt('Order my usual')}
                className="mt-2 cursor-pointer text-[11px] font-bold text-[#EA580C] hover:underline"
              >
                Repeat My Usual →
              </button>
            </div>
          )}

          {/* Thread list */}
          <div className="mt-5 flex-1 overflow-y-auto">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
              Recent Threads
            </p>
            {conversations.length === 0 ? (
              <p className="text-xs text-[#57534E]">No saved conversations yet.</p>
            ) : (
              <div className="space-y-1">
                {conversations.map((c) => {
                  const active = c.id === activeConversationId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => selectConversation(c.id)}
                      className={`w-full cursor-pointer truncate rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                        active
                          ? 'bg-[#FFF0E5] text-[#9A3412]'
                          : 'text-[#1C1917] hover:bg-[#EDE6DA]'
                      }`}
                    >
                      {c.title}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-4 space-y-1 border-t border-[#E7E0D6] pt-3 text-xs">
            <Link
              href="/restaurants"
              className="block rounded-lg px-2.5 py-1.5 font-medium text-[#57534E] hover:bg-[#EDE6DA] hover:text-[#1C1917]"
            >
              Explore 120 Restaurants
            </Link>
            <Link
              href="/orders"
              className="block rounded-lg px-2.5 py-1.5 font-medium text-[#57534E] hover:bg-[#EDE6DA] hover:text-[#1C1917]"
            >
              Order History
            </Link>
            <Link
              href="/profile"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium text-[#57534E] hover:bg-[#EDE6DA] hover:text-[#1C1917]"
            >
              <User className="h-3.5 w-3.5" />
              Safety Profile
            </Link>
          </div>
        </aside>

        {/* Center Chat + Recommended Dishes + Tool Trace */}
        <section className="flex min-h-[calc(100vh-4rem)] flex-col bg-[#FFFBF5]">
          {/* Sub-header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E0D6] bg-white/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="lg:hidden"
                onClick={() => setMobileHistoryOpen(true)}
              >
                <History className="h-3.5 w-3.5" />
                History
              </Button>
              <div>
                <h1 className="flex flex-wrap items-center gap-1.5 font-display text-base font-bold">
                  <Sparkles className="h-4 w-4 text-[#EA580C]" />
                  Twiggy Genie AI Agent
                  {localDemoNoGemini && (
                    <span className="rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
                      Local Demo Mode — Gemini API not connected
                    </span>
                  )}
                </h1>
                <p className="text-[11px] text-[#57534E]">
                  Powered by remote Streamable HTTP MCP (<code className="font-mono">/mcp</code>)
                </p>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              className="lg:hidden"
              onClick={() => setMobileCartOpen(true)}
            >
              <ShoppingBag className="h-3.5 w-3.5 text-[#EA580C]" />
              Cart ({cartItemCount}) • ₹{cart?.totalRupees ?? 0}
            </Button>
          </div>

          {/* Messages */}
          <div
            ref={chatScrollRef}
            className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6"
            aria-live="polite"
          >
            {messages.length === 0 ? (
              <div className="mx-auto max-w-2xl py-6 text-center">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF0E5] text-[#EA580C]">
                  <Sparkles className="h-6 w-6" />
                </span>
                <h2 className="mt-3 font-display text-xl font-extrabold text-[#1C1917]">
                  What can Genie order safely for you today?
                </h2>
                <p className="mt-1.5 text-sm text-[#57534E]">
                  Ask naturally in English or Hinglish. Genie checks menus via MCP, builds
                  Safety Passports, rescues zero-match constraints, and always asks before ordering.
                </p>

                <div className="mt-6 grid gap-2 sm:grid-cols-2">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => submitPrompt(prompt)}
                      className="cursor-pointer rounded-xl border border-[#E7E0D6] bg-white px-3.5 py-2.5 text-left text-xs font-medium text-[#1C1917] transition hover:border-[#EA580C] hover:bg-[#FFF0E5]/50"
                    >
                      “{prompt}”
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const textParts = msg.parts
                  .filter((p) => isTextUIPart(p))
                  .map((p) => p.text)
                  .join('\n');

                const liveToolParts: ToolTracePart[] = [];
                const smartRescues: SmartRescueResult[] = [];
                const matchedDishes: SearchDishMatch[] = [];
                const previews: OrderPreviewResponse[] = [];
                const placedOrders: Array<{ id: string; restaurantName: string; total: number; status: string }> = [];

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
                          (sc.details as Record<string, unknown>).smartRescue as SmartRescueResult
                        );
                      }
                      if (Array.isArray(sc.topMatchingDishes)) {
                        matchedDishes.push(
                          ...(sc.topMatchingDishes as SearchDishMatch[]).slice(0, 3)
                        );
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

                const traceParts =
                  liveToolParts.length > 0
                    ? liveToolParts
                    : persistedTraces[msg.id] ?? [];

                const isUser = msg.role === 'user';

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-2xl rounded-2xl px-4 py-3 text-sm ${
                        isUser
                          ? 'bg-[#1C1917] text-white'
                          : 'w-full border border-[#E7E0D6] bg-white text-[#1C1917]'
                      }`}
                    >
                      {!isUser && <ToolCallTraceAccordion parts={traceParts} />}

                      {textParts && (
                        <div className="whitespace-pre-wrap leading-relaxed">
                          {textParts}
                        </div>
                      )}

                      {/* Inline Dish Cards */}
                      {!isUser && matchedDishes.length > 0 && (
                        <div className="mt-3 grid gap-2.5">
                          {matchedDishes.map((m) => (
                            <div
                              key={m.dish.id}
                              className="rounded-xl border border-[#E7E0D6] bg-[#FFFBF5] p-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="font-semibold text-[#1C1917]">
                                    {m.dish.name}{' '}
                                    <span className="font-mono text-xs text-[#57534E]">
                                      ({m.dish.id} • {m.restaurant.name})
                                    </span>
                                  </p>
                                </div>
                                <Button
                                  size="sm"
                                  disabled={busyDishId === m.dish.id}
                                  onClick={() =>
                                    handleCartMutation('add', m.dish.id, 1)
                                  }
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Add ₹{m.dish.price}
                                </Button>
                              </div>
                              <div className="mt-2">
                                <SafetyPassportBadge passport={m.safetyPassport} compact />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Inline Smart Rescue Panels */}
                      {!isUser &&
                        smartRescues.map((sr, i) => (
                          <div key={i} className="mt-3">
                            <SmartRescuePanel
                              rescue={sr}
                              busyDishId={busyDishId}
                              onSelectDish={(dishId) =>
                                handleCartMutation('add', dishId, 1, { replace_cart: true })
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

                      {/* Inline Order Preview CTA */}
                      {!isUser &&
                        previews.map((prev, i) => (
                          <div
                            key={i}
                            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FED7AA] bg-[#FFF0E5] p-3 text-xs"
                          >
                            <div>
                              <p className="font-bold text-[#9A3412]">
                                Order Preview Ready • ₹{prev.total_rupees}
                                {prev.requires_second_confirm ? ' (> ₹2,000 Two-Stage)' : ''}
                              </p>
                              <p className="text-[#57534E]">
                                {prev.restaurant.name} • ETA {prev.eta_minutes} min
                              </p>
                            </div>
                            <Link href="/checkout">
                              <Button size="sm">
                                Review & Confirm
                                <ArrowRight className="h-3.5 w-3.5" />
                              </Button>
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

                      {!isUser && textParts && (
                        <div className="mt-2 flex justify-end">
                          <SpeakMessageButton text={textParts} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isBusy && (
              <div className="flex items-center gap-2 text-xs text-[#57534E]">
                <Sparkles className="h-3.5 w-3.5 animate-spin text-[#EA580C]" />
                Genie is calling MCP tools & validating Safety Passports...
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#FECDD3] bg-[#FFE4E6] px-4 py-3 text-xs font-medium text-[#9F1239]"
              >
                {error.message || 'Unable to reach Genie AI right now.'}
              </div>
            )}
          </div>

          {/* Composer */}
          <div className="border-t border-[#E7E0D6] bg-white p-3 sm:p-4">
            <form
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
                placeholder="Order spicy veg under ₹300 in 30 mins, no peanuts..."
                aria-label="Message Twiggy Genie"
              />
              {isBusy ? (
                <Button type="button" variant="danger" onClick={() => stop()}>
                  <Square className="h-4 w-4" />
                  Stop
                </Button>
              ) : (
                <Button type="submit" disabled={!inputText.trim()}>
                  <Send className="h-4 w-4" />
                  Send
                </Button>
              )}
            </form>
          </div>
        </section>

        {/* Right Live Cart & Safety Passport Panel */}
        <aside
          className={`${
            mobileCartOpen
              ? 'fixed inset-y-16 right-0 z-30 w-full max-w-sm shadow-2xl'
              : 'hidden'
          } flex flex-col border-l border-[#E7E0D6] bg-white p-4 lg:static lg:flex`}
        >
          <div className="flex items-center justify-between pb-3 border-b border-[#F3EDE4]">
            <h2 className="flex items-center gap-1.5 font-display text-base font-bold">
              <ShoppingBag className="h-4 w-4 text-[#EA580C]" />
              Live Cart ({cartItemCount})
            </h2>
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              className="cursor-pointer rounded-lg p-1 hover:bg-[#F7F3EC] lg:hidden"
              aria-label="Close cart drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {cartNotice && (
            <div className="mt-3 space-y-2 rounded-xl border border-[#FECDD3] bg-[#FFE4E6] px-3 py-2 text-xs text-[#9F1239]">
              <p>{cartNotice}</p>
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
                  Approve Budget Override &amp; Add
                </Button>
              )}
            </div>
          )}

          <div className="mt-3 flex-1 space-y-3 overflow-y-auto">
            {cart && cart.items.length > 0 ? (
              <>
                {cart.items.map((item) => (
                  <Card key={item.cartItemId} className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#1C1917]">
                          {item.dish.name}
                        </p>
                        <p className="font-mono text-[11px] text-[#57534E]">
                          {item.dish.id} • ₹{item.unitPriceRupees}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-bold">
                        ₹{item.lineTotalRupees}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-lg border border-[#E7E0D6] bg-[#F7F3EC]">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.dish.name}`}
                          disabled={busyDishId === item.dish.id}
                          onClick={() =>
                            handleCartMutation('set_quantity', item.dish.id, item.quantity - 1)
                          }
                          className="cursor-pointer p-1.5 hover:text-[#EA580C]"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="px-2 font-mono text-xs font-bold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.dish.name}`}
                          disabled={busyDishId === item.dish.id}
                          onClick={() =>
                            handleCartMutation('set_quantity', item.dish.id, item.quantity + 1)
                          }
                          className="cursor-pointer p-1.5 hover:text-[#EA580C]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove ${item.dish.name}`}
                        disabled={busyDishId === item.dish.id}
                        onClick={() => handleCartMutation('remove', item.dish.id, 0)}
                        className="cursor-pointer p-1 text-[#9F1239]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </Card>
                ))}

                <CartSafetyPassportPanel
                  passport={cart.cartSafetyPassport}
                  onRefresh={loadCart}
                  onPreviewOrder={() => router.push('/checkout')}
                />
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-[#DFD5C7] bg-[#FFFBF5] p-6 text-center text-xs text-[#57534E]">
                <p className="font-medium text-[#1C1917]">No items in cart yet</p>
                <p className="mt-1">
                  Tell Genie what you&apos;d like to eat, or add dishes from Smart Rescue cards.
                </p>
              </div>
            )}
          </div>

          <div className="mt-3 border-t border-[#E7E0D6] pt-3">
            <Button
              className="w-full"
              disabled={!cart || cart.items.length === 0 || !cart.cartSafetyPassport.isCheckoutAllowed}
              onClick={() => router.push('/checkout')}
            >
              Review &amp; Preview Order
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}
