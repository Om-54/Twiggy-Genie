import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { DishRow, RestaurantRow } from '@/lib/database/types';
import {
  ALLERGEN_CLEAR_HEADLINE,
  CROSS_CONTAMINATION_NOTICE,
  assertNoProhibitedSafetyCopy,
  buildCartSafetyPassport,
  buildDishSafetyPassport,
} from '@/lib/safety-passport';
import { runSmartRescue } from '@/lib/smart-rescue';
import {
  CartSafetyPassportPanel,
  SafetyPassportBadge,
} from '@/components/safety-passport';
import { SmartRescuePanel } from '@/components/smart-rescue';

afterEach(() => {
  cleanup();
});

const dataDir = path.resolve(process.cwd(), 'data');
const restaurants = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8')
) as RestaurantRow[];
const dishes = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf8')
) as DishRow[];

const restaurantMap = new Map<string, RestaurantRow>(restaurants.map((r) => [r.id, r]));
const dishMap = new Map<string, DishRow>(dishes.map((d) => [d.id, d]));

function getRestaurant(id: string): RestaurantRow {
  const r = restaurantMap.get(id);
  if (!r) throw new Error(`Missing restaurant ${id}`);
  return r;
}

function getDish(id: string): DishRow {
  const d = dishMap.get(id);
  if (!d) throw new Error(`Missing dish ${id}`);
  return d;
}

describe('USP UI Components — SafetyPassportBadge, CartSafetyPassportPanel, SmartRescuePanel', () => {
  it('renders SafetyPassportBadge with clear compliance copy, accessible toggle, and expanded receipt', () => {
    const r085 = getRestaurant('R085');
    const d2114 = getDish('D2114');
    const passport = buildDishSafetyPassport({
      dish: d2114,
      restaurant: r085,
      profile: {
        city: 'Bengaluru',
        diet: 'veg',
        allergens: ['peanut'],
        maxBudgetRupees: 300,
        maxEtaMinutes: 30,
      },
      cartVersion: 2,
    });

    const { container } = render(<SafetyPassportBadge passport={passport} />);

    expect(screen.getByText('PASS')).toBeInTheDocument();
    expect(screen.getByText(ALLERGEN_CLEAR_HEADLINE)).toBeInTheDocument();
    expect(screen.getByText('₹272')).toBeInTheDocument();
    expect(screen.getByText('19 min')).toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: /safety passport/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(passport.passportId)).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(passport.passportId)).toBeInTheDocument();
    expect(screen.getByText('v2')).toBeInTheDocument();
    expect(screen.getByText('City Match')).toBeInTheDocument();
    expect(screen.getByText('Allergen Check')).toBeInTheDocument();
    expect(screen.getByText(CROSS_CONTAMINATION_NOTICE)).toBeInTheDocument();

    // Verify rendered UI text obeys compliance safety copy rules
    expect(assertNoProhibitedSafetyCopy(container.textContent ?? '')).toBe(true);
  });

  it('renders FAIL and UNKNOWN states explicitly in SafetyPassportBadge', () => {
    const prawnDish = dishes.find(
      (d) => d.allergens.includes('shellfish') && getRestaurant(d.restaurant_id).is_open
    );
    expect(prawnDish).toBeDefined();
    if (!prawnDish) return;
    const prawnRest = getRestaurant(prawnDish.restaurant_id);

    const failedPassport = buildDishSafetyPassport({
      dish: prawnDish,
      restaurant: prawnRest,
      profile: { city: prawnRest.city, diet: 'nonveg', allergens: ['shellfish'] },
    });

    render(<SafetyPassportBadge passport={failedPassport} />);
    expect(screen.getByText('FAIL')).toBeInTheDocument();
    expect(
      screen.getByText(/Blocked: matches listed allergen \(shellfish\)/i)
    ).toBeInTheDocument();

    cleanup();

    const unknownPassport = buildDishSafetyPassport({
      dish: getDish('D2114'),
      restaurant: getRestaurant('R085'),
      profile: { city: 'Bengaluru', diet: 'veg', allergens: ['sesame'] },
    });
    render(<SafetyPassportBadge passport={unknownPassport} defaultExpanded />);
    expect(screen.getAllByText('UNKNOWN').length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getAllByText(/sesame.*cannot be verified/i).length
    ).toBeGreaterThanOrEqual(1);
  });

  it('renders CartSafetyPassportPanel with > ₹2,000 warning vs <= ₹2,000 and handles staleness', () => {
    const r004 = getRestaurant('R004');
    const d0079 = getDish('D0079'); // ₹286

    // 10x D0079 = ₹2,860 (> ₹2,000 threshold, over ₹400 budget)
    const highValueCart = buildCartSafetyPassport({
      cartId: 'cart-high',
      items: [{ dish: d0079, restaurant: r004, quantity: 10 }],
      profile: { city: 'Hyderabad', diet: 'veg', allergens: [], maxBudgetRupees: 400 },
      cartVersion: 3,
    });

    const onPreviewOrder = vi.fn();
    render(
      <CartSafetyPassportPanel passport={highValueCart} onPreviewOrder={onPreviewOrder} />
    );

    expect(screen.getByText('Cart Safety Passport')).toBeInTheDocument();
    expect(screen.getByText(r004.name)).toBeInTheDocument();
    expect(screen.getByText('₹2,860')).toBeInTheDocument();
    expect(screen.getByText(/Zero hidden fees/i)).toBeInTheDocument();
    expect(screen.getByText(/Two-Stage Confirmation Required/i)).toBeInTheDocument();
    expect(screen.getByText(/\+₹2,460 over budget/i)).toBeInTheDocument();
    expect(screen.getByText(CROSS_CONTAMINATION_NOTICE)).toBeInTheDocument();

    const previewBtn = screen.getByRole('button', { name: /review & preview order/i });
    expect(previewBtn).toBeEnabled();
    fireEvent.click(previewBtn);
    expect(onPreviewOrder).toHaveBeenCalledTimes(1);

    cleanup();

    // Exactly ₹2,000 does NOT trigger two-stage confirmation warning
    const dishAt2000: DishRow = { ...d0079, id: 'D9200', price: 2000 };
    const exact2000Cart = buildCartSafetyPassport({
      cartId: 'cart-2000',
      items: [{ dish: dishAt2000, restaurant: r004, quantity: 1 }],
      profile: { city: 'Hyderabad', diet: 'veg', allergens: [] },
      cartVersion: 1,
    });
    render(<CartSafetyPassportPanel passport={exact2000Cart} />);
    expect(screen.queryByText(/Two-Stage Confirmation Required/i)).not.toBeInTheDocument();

    cleanup();

    // Stale CartSafetyPassport blocks preview and exposes Refresh callback
    const generatedAt = new Date('2026-12-25T10:00:00.000Z');
    const staleCart = buildCartSafetyPassport({
      cartId: 'cart-stale',
      items: [{ dish: d0079, restaurant: r004, quantity: 2 }],
      profile: { city: 'Hyderabad', diet: 'veg', allergens: [] },
      cartVersion: 2,
      expectedCartVersion: 1,
      generatedAt: generatedAt.toISOString(),
      now: new Date(generatedAt.getTime() + 10_000),
    });

    const onRefresh = vi.fn();
    render(
      <CartSafetyPassportPanel
        passport={staleCart}
        onRefresh={onRefresh}
        onPreviewOrder={onPreviewOrder}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Stale — Refresh Required/i);
    expect(screen.getByRole('button', { name: /review & preview order/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('renders SmartRescuePanel with locked hard constraints, 3 Pareto cards, explicit approval, and quick replies', () => {
    const rescue = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Bengaluru',
        diet: 'jain',
        allergens: [],
        maxBudgetRupees: 200,
        maxEtaMinutes: 15,
      },
    });

    const onSelectDish = vi.fn();
    const onUpdateFilter = vi.fn();

    const { container } = render(
      <SmartRescuePanel
        rescue={rescue}
        onSelectDish={onSelectDish}
        onUpdateFilter={onUpdateFilter}
      />
    );

    // Must never auto-add on mount
    expect(onSelectDish).not.toHaveBeenCalled();

    expect(screen.getByText('Genie Smart Rescue')).toBeInTheDocument();
    expect(
      screen.getByText(rescue.hardConstraintsPreserved.lockedHardNote)
    ).toBeInTheDocument();
    expect(screen.getByText(/140 safe • 135 dominated removed/i)).toBeInTheDocument();

    for (const alt of rescue.alternatives) {
      expect(screen.getByText(alt.dishName)).toBeInTheDocument();
      expect(screen.getByText(alt.archetypeLabel)).toBeInTheDocument();
    }

    // Explicit "Add with Confirmation" CTA
    const addButtons = screen.getAllByRole('button', { name: /add with confirmation/i });
    expect(addButtons).toHaveLength(3);
    fireEvent.click(addButtons[0]!);
    expect(onSelectDish).toHaveBeenCalledWith(
      rescue.alternatives[0]!.dishId,
      rescue.alternatives[0]!.restaurantId
    );

    // Clarifying question + clickable quick replies
    expect(screen.getByText(rescue.clarifyingQuestion!.question)).toBeInTheDocument();
    const filterReply = rescue.clarifyingQuestion!.suggestedQuickReplies.find(
      (r) => r.actionType === 'update_flexible_filter'
    );
    expect(filterReply).toBeDefined();
    if (filterReply) {
      fireEvent.click(screen.getByRole('button', { name: filterReply.label }));
      expect(onUpdateFilter).toHaveBeenCalledWith(filterReply);
    }

    // Compliance copy check across the entire SmartRescuePanel output
    expect(assertNoProhibitedSafetyCopy(container.textContent ?? '')).toBe(true);
  });
});
