import type { CityName } from '@/lib/database/types';
import type { CanonicalAllergen } from './types';

export const CANONICAL_ALLERGENS: readonly CanonicalAllergen[] = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

export const CITY_DEFAULT_COORDINATES: Record<
  CityName,
  { readonly lat: number; readonly lng: number }
> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871 },
  Chennai: { lat: 13.06893, lng: 80.27467 },
  Delhi: { lat: 28.62248, lng: 77.21457 },
  Hyderabad: { lat: 17.38923, lng: 78.48036 },
  Mumbai: { lat: 19.05897, lng: 72.87822 },
  Pune: { lat: 18.51159, lng: 73.87447 },
};

export const EARTH_RADIUS_KM = 6371.0;
export const URBAN_TRAVEL_SPEED_KMH = 25.0;
export const DISPATCH_BUFFER_MINUTES = 2;

export const DELIVERY_FEE_RUPEES = 0;
export const HIGH_VALUE_THRESHOLD_RUPEES = 2000;
export const PASSPORT_TTL_MS = 900_000;

export const ALLERGEN_CLEAR_HEADLINE = 'No listed allergen match';

export const CROSS_CONTAMINATION_NOTICE =
  'Based solely on listed menu allergen tags (7 tracked categories: peanut, tree_nut, dairy, gluten, soy, egg, shellfish). Kitchen cross-contamination, shared fryers, unlabelled garnishes, and recipe changes are not guaranteed.';

export const DEFAULT_DATA_LIMITATIONS: readonly string[] = [
  CROSS_CONTAMINATION_NOTICE,
  'Delivery ETA uses Haversine straight-line distance at 25 km/h urban speed plus a 2-minute dispatch buffer and dish prep time.',
];

export const PROHIBITED_SAFETY_COPY_PATTERNS: readonly RegExp[] = [
  /guaranteed\s+allergy[- ]?safe/i,
  /100%\s+allergen[- ]?free/i,
  /certified\s+safe/i,
  /zero\s+risk/i,
  /completely\s+allergen[- ]?free/i,
  /allergy[- ]?proof/i,
];

export const ALLERGEN_ALIAS_MAP: Record<string, CanonicalAllergen> = {
  // 1. peanut
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  moongphali: 'peanut',
  singdana: 'peanut',

  // 2. tree_nut
  tree_nut: 'tree_nut',
  tree_nuts: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  kaju: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  badam: 'tree_nut',
  pistachio: 'tree_nut',
  pistachios: 'tree_nut',
  pista: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  hazelnut: 'tree_nut',
  hazelnuts: 'tree_nut',
  pecan: 'tree_nut',
  pecans: 'tree_nut',

  // 3. dairy
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  milk_protein: 'dairy',
  'milk protein': 'dairy',
  casein: 'dairy',
  whey: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  cream: 'dairy',
  malai: 'dairy',
  curd: 'dairy',
  yogurt: 'dairy',
  yoghurt: 'dairy',
  dahi: 'dairy',
  khoya: 'dairy',
  mawa: 'dairy',

  // 4. gluten
  gluten: 'gluten',
  wheat: 'gluten',
  maida: 'gluten',
  atta: 'gluten',
  barley: 'gluten',
  rye: 'gluten',
  semolina: 'gluten',
  sooji: 'gluten',
  suji: 'gluten',
  rava: 'gluten',

  // 5. soy
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  soy_sauce: 'soy',
  'soy sauce': 'soy',
  soya_sauce: 'soy',
  'soya sauce': 'soy',
  tofu: 'soy',
  edamame: 'soy',

  // 6. egg
  egg: 'egg',
  eggs: 'egg',
  anda: 'egg',
  mayo: 'egg',
  mayonnaise: 'egg',
  albumin: 'egg',

  // 7. shellfish
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  shrimps: 'shellfish',
  crab: 'shellfish',
  crabs: 'shellfish',
  lobster: 'shellfish',
  lobsters: 'shellfish',
  crustacean: 'shellfish',
  crustaceans: 'shellfish',
  jhinga: 'shellfish',
};

export const DISH_NAME_ALLERGEN_HEURISTICS: ReadonlyArray<{
  readonly allergen: CanonicalAllergen;
  readonly pattern: RegExp;
}> = [
  {
    allergen: 'shellfish',
    pattern: /\b(prawn|prawns|shrimp|shrimps|crab|crabs|lobster|jhinga|shellfish)\b/i,
  },
  {
    allergen: 'dairy',
    pattern: /\b(paneer|butter|ghee|malai|kheer|rasmalai|lassi|dahi|cheese|curd|khoya|mawa|cream)\b/i,
  },
  {
    allergen: 'peanut',
    pattern: /\b(peanut|peanuts|groundnut|groundnuts|moongphali|singdana)\b/i,
  },
  {
    allergen: 'egg',
    pattern: /\b(egg|eggs|omelette|omelet|anda|bhurji)\b/i,
  },
  {
    allergen: 'tree_nut',
    pattern: /\b(kaju|badam|pista|cashew|almond|pistachio|walnut)\b/i,
  },
];
