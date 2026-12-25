'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, MapPin, Save } from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { Button, Card, Input, Select, StatusPill } from '@/components/ui/primitives';
import { CITIES, DIETARY_MODES, type CityName, type DietaryMode } from '@/lib/database/types';

const CANONICAL_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

const CITY_CENTROIDS: Record<CityName, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871 },
  Chennai: { lat: 13.06893, lng: 80.27467 },
  Delhi: { lat: 28.62248, lng: 77.21457 },
  Hyderabad: { lat: 17.38923, lng: 78.48036 },
  Mumbai: { lat: 19.05897, lng: 72.87822 },
  Pune: { lat: 18.51159, lng: 73.87447 },
};

export default function ProfilePage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState<CityName>('Bengaluru');
  const [diet, setDiet] = useState<DietaryMode>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState('');
  const [defaultBudget, setDefaultBudget] = useState('');
  const [maxEtaMinutes, setMaxEtaMinutes] = useState('');
  const [spiceMin, setSpiceMin] = useState('');
  const [spiceMax, setSpiceMax] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLat, setDeliveryLat] = useState('');
  const [deliveryLng, setDeliveryLng] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/profile')
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && data.profile) {
          const p = data.profile;
          setName(p.name ?? '');
          setEmail(p.email ?? '');
          setCity((p.city as CityName) ?? 'Bengaluru');
          setDiet((p.diet as DietaryMode) ?? 'veg');
          setAllergens(Array.isArray(p.allergens) ? p.allergens : []);
          setDefaultBudget(p.default_budget != null ? String(p.default_budget) : '');
          setMaxEtaMinutes(p.max_eta_minutes != null ? String(p.max_eta_minutes) : '');
          setSpiceMin(p.spice_min != null ? String(p.spice_min) : '');
          setSpiceMax(p.spice_max != null ? String(p.spice_max) : '');
          setDeliveryAddress(p.delivery_address ?? '');
          setDeliveryLat(p.delivery_lat != null ? String(p.delivery_lat) : '');
          setDeliveryLng(p.delivery_lng != null ? String(p.delivery_lng) : '');
        }
      })
      .finally(() => setLoading(false));
  }, []);

  function toggleAllergen(tag: string) {
    setAllergens((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  }

  function addCustomAllergen() {
    const clean = customAllergen.trim().toLowerCase();
    if (!clean) return;
    if (!allergens.includes(clean)) {
      setAllergens((prev) => [...prev, clean]);
    }
    setCustomAllergen('');
  }

  const untrackedAllergens = allergens.filter(
    (a) => !(CANONICAL_ALLERGENS as readonly string[]).includes(a.toLowerCase())
  );

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const payload = {
        name: name.trim() || 'User',
        city,
        diet,
        allergens,
        default_budget: defaultBudget.trim() ? Number(defaultBudget) : null,
        max_eta_minutes: maxEtaMinutes.trim() ? Number(maxEtaMinutes) : null,
        spice_min: spiceMin.trim() ? Number(spiceMin) : null,
        spice_max: spiceMax.trim() ? Number(spiceMax) : null,
        delivery_address: deliveryAddress.trim() || `${city} City Center`,
        delivery_lat: deliveryLat.trim() ? Number(deliveryLat) : null,
        delivery_lng: deliveryLng.trim() ? Number(deliveryLng) : null,
      };

      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setFeedback({ type: 'err', text: json.message ?? 'Failed saving preferences.' });
        return;
      }

      setFeedback({
        type: 'ok',
        text: json.passportsInvalidated
          ? 'Profile saved. Pending order confirmations were automatically invalidated so Safety Passports refresh cleanly.'
          : 'Safety profile and delivery preferences saved.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    } finally {
      setSaving(false);
    }
  }

  const centroid = CITY_CENTROIDS[city];

  return (
    <div className="min-h-screen bg-[#FFFBF5]">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#1C1917]">
              Safety Profile & Delivery Preferences
            </h1>
            <p className="text-sm text-[#57534E]">
              Every Safety Passport, Smart Rescue query, and MCP tool enforces these settings deterministically.
            </p>
          </div>
          {email && <span className="font-mono text-xs text-[#57534E]">{email}</span>}
        </div>

        <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#FDE68A] bg-[#FEF3C7] px-4 py-3 text-xs font-medium text-[#92400E]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Updating city, diet, allergens, budget, or delivery coordinates invalidates any open order confirmation tokens so Safety Passports re-verify against the database.
        </div>

        {loading ? (
          <Card className="p-8 text-center text-sm text-[#57534E]">Loading profile...</Card>
        ) : (
          <form onSubmit={handleSave} className="grid gap-6 md:grid-cols-2">
            {/* Hard Safety Constraints */}
            <Card className="border-[#FECDD3] p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Hard Safety Constraints</h2>
                <StatusPill tone="fail">
                  <Lock className="h-3 w-3" />
                  Never Relaxed
                </StatusPill>
              </div>
              <p className="mt-1 text-xs text-[#57534E]">
                Enforced strictly on search, cart additions, previews, and order placement.
              </p>

              <div className="mt-5 space-y-4">
                <div>
                  <label htmlFor="prof-city" className="mb-1.5 block text-xs font-semibold">
                    City
                  </label>
                  <Select
                    id="prof-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value as CityName)}
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label htmlFor="prof-diet" className="mb-1.5 block text-xs font-semibold">
                    Dietary Preference
                  </label>
                  <Select
                    id="prof-diet"
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietaryMode)}
                  >
                    {DIETARY_MODES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                  <p className="mt-1 text-[11px] text-[#57534E]">
                    Jain requires strict vegetarian + jain_friendly dishes. Eggetarian allows veg & egg dishes unless egg allergen is declared.
                  </p>
                </div>

                <div>
                  <span className="mb-2 block text-xs font-semibold">
                    Declared Allergens (7 Tracked Dataset Tags)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {CANONICAL_ALLERGENS.map((tag) => {
                      const active = allergens.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleAllergen(tag)}
                          className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition ${
                            active
                              ? 'border-[#9F1239] bg-[#FFE4E6] text-[#9F1239]'
                              : 'border-[#E7E0D6] bg-[#F7F3EC] text-[#57534E]'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 flex gap-2">
                    <Input
                      value={customAllergen}
                      onChange={(e) => setCustomAllergen(e.target.value)}
                      placeholder="Add allergen or alias (e.g. cashews, sesame)"
                      aria-label="Custom allergen"
                    />
                    <Button type="button" variant="secondary" onClick={addCustomAllergen}>
                      Add
                    </Button>
                  </div>

                  {allergens.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {allergens.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleAllergen(item)}
                          className="cursor-pointer rounded-full bg-[#FFE4E6] px-2.5 py-0.5 text-xs font-medium text-[#9F1239]"
                          title="Click to remove"
                        >
                          {item} ×
                        </button>
                      ))}
                    </div>
                  )}

                  {untrackedAllergens.length > 0 && (
                    <div className="mt-3 rounded-xl border border-[#CBD5E1] bg-[#F1F5F9] p-3 text-xs text-[#334155]">
                      <strong>Conservative Protection Active:</strong>{' '}
                      <span className="font-mono">{untrackedAllergens.join(', ')}</span> is outside
                      the 7 dataset-tracked allergen categories. Autonomous AI ordering will mark
                      dishes as <em>Unverified</em> and block blind checkout.
                    </div>
                  )}
                </div>
              </div>
            </Card>

            {/* Flexible Targets & Delivery Coordinates */}
            <Card className="p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Flexible Targets & Address</h2>
                <StatusPill tone="warn">Optimizable by Smart Rescue</StatusPill>
              </div>
              <p className="mt-1 text-xs text-[#57534E]">
                Smart Rescue may propose trade-offs on budget, ETA, or spice only with your explicit approval.
              </p>

              <div className="mt-5 space-y-4">
                <div>
                  <label htmlFor="prof-name" className="mb-1.5 block text-xs font-semibold">
                    Name
                  </label>
                  <Input
                    id="prof-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="prof-address" className="mb-1.5 block text-xs font-semibold">
                    Delivery Address
                  </label>
                  <Input
                    id="prof-address"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder={`${city} City Center`}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="prof-budget" className="mb-1.5 block text-xs font-semibold">
                      Default Budget (₹)
                    </label>
                    <Input
                      id="prof-budget"
                      type="number"
                      min={50}
                      max={100000}
                      value={defaultBudget}
                      onChange={(e) => setDefaultBudget(e.target.value)}
                      placeholder="e.g. 400"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-eta" className="mb-1.5 block text-xs font-semibold">
                      Max ETA (minutes)
                    </label>
                    <Input
                      id="prof-eta"
                      type="number"
                      min={5}
                      max={240}
                      value={maxEtaMinutes}
                      onChange={(e) => setMaxEtaMinutes(e.target.value)}
                      placeholder="e.g. 30"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="prof-smin" className="mb-1.5 block text-xs font-semibold">
                      Min Spice (0–5)
                    </label>
                    <Input
                      id="prof-smin"
                      type="number"
                      min={0}
                      max={5}
                      value={spiceMin}
                      onChange={(e) => setSpiceMin(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-smax" className="mb-1.5 block text-xs font-semibold">
                      Max Spice (0–5)
                    </label>
                    <Input
                      id="prof-smax"
                      type="number"
                      min={0}
                      max={5}
                      value={spiceMax}
                      onChange={(e) => setSpiceMax(e.target.value)}
                      placeholder="5"
                    />
                  </div>
                </div>

                <div className="rounded-xl bg-[#F7F3EC] p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#1C1917]">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#EA580C]" />
                      Delivery Coordinates (Optional Override)
                    </span>
                    <button
                      type="button"
                      className="cursor-pointer text-[11px] font-medium text-[#EA580C] hover:underline"
                      onClick={() => {
                        setDeliveryLat('');
                        setDeliveryLng('');
                      }}
                    >
                      Use {city} Centroid
                    </button>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[#57534E]">
                    Default {city} centroid: {centroid.lat}, {centroid.lng}
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <Input
                      aria-label="Custom Latitude"
                      type="number"
                      step="any"
                      value={deliveryLat}
                      onChange={(e) => setDeliveryLat(e.target.value)}
                      placeholder={String(centroid.lat)}
                    />
                    <Input
                      aria-label="Custom Longitude"
                      type="number"
                      step="any"
                      value={deliveryLng}
                      onChange={(e) => setDeliveryLng(e.target.value)}
                      placeholder={String(centroid.lng)}
                    />
                  </div>
                </div>
              </div>
            </Card>

            <div className="md:col-span-2 flex flex-col gap-3">
              {feedback && (
                <div
                  role="status"
                  className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
                    feedback.type === 'ok'
                      ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]'
                      : 'border-[#FECDD3] bg-[#FFE4E6] text-[#9F1239]'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {feedback.text}
                </div>
              )}

              <Button type="submit" size="lg" disabled={saving}>
                <Save className="h-4 w-4" />
                {saving ? 'Saving Safety Profile...' : 'Save Safety Profile'}
              </Button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
