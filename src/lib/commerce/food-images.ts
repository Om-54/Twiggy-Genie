export interface FoodPhotoAsset {
  src: string;
  alt: string;
  categoryLabel: string;
}

const FOOD_ASSETS = {
  northIndianVeg: {
    src: '/images/food/north-indian-veg.webp',
    alt: 'Representative culinary photograph of North Indian paneer curry, dal makhani, and garlic naan',
    categoryLabel: 'North Indian Veg',
  },
  northIndianNonVeg: {
    src: '/images/food/north-indian-nonveg.webp',
    alt: 'Representative culinary photograph of smoky tandoori chicken tikka and curry with naan',
    categoryLabel: 'North Indian Non-Veg',
  },
  southIndianDosa: {
    src: '/images/food/south-indian-dosa.webp',
    alt: 'Representative culinary photograph of crisp masala dosa on a banana leaf with chutneys and sambar',
    categoryLabel: 'South Indian Dosa',
  },
  southIndianTiffin: {
    src: '/images/food/south-indian-tiffin.webp',
    alt: 'Representative culinary photograph of steamed idlis, medu vada, chutneys, sambar, and filter coffee',
    categoryLabel: 'South Indian Tiffin',
  },
  biryaniVeg: {
    src: '/images/food/biryani-veg.webp',
    alt: 'Representative culinary photograph of fragrant paneer and vegetable dum biryani in a copper handi',
    categoryLabel: 'Veg Biryani',
  },
  biryaniNonVeg: {
    src: '/images/food/biryani-nonveg.webp',
    alt: 'Representative culinary photograph of Hyderabadi spiced chicken dum biryani with raita',
    categoryLabel: 'Dum Biryani',
  },
  paneerSpecialty: {
    src: '/images/food/paneer-specialty.webp',
    alt: 'Representative culinary photograph of charred kadai paneer and roasted peppers',
    categoryLabel: 'Paneer Special',
  },
  streetFood: {
    src: '/images/food/street-food.webp',
    alt: 'Representative culinary photograph of crispy samosas and buttery pav bhaji with mint chutney',
    categoryLabel: 'Street Food',
  },
  indoChinese: {
    src: '/images/food/indo-chinese.webp',
    alt: 'Representative culinary photograph of hakka noodles and crispy glazed manchurian bowls',
    categoryLabel: 'Indo-Chinese',
  },
  indianDesserts: {
    src: '/images/food/indian-desserts.webp',
    alt: 'Representative culinary photograph of saffron gulab jamun and creamy rasmalai in brass bowls',
    categoryLabel: 'Indian Desserts',
  },
  healthyBowl: {
    src: '/images/food/healthy-bowl.webp',
    alt: 'Representative culinary photograph of spiced quinoa, chickpeas, paneer, greens, and mint dressing bowl',
    categoryLabel: 'Healthy Bowl',
  },
  seafoodCoastal: {
    src: '/images/food/seafood-coastal.webp',
    alt: 'Representative culinary photograph of coastal masala fish fry and aromatic prawn curry',
    categoryLabel: 'Coastal Seafood',
  },
} as const satisfies Record<string, FoodPhotoAsset>;

/**
 * Resolves an authentic culinary category photograph from dataset dish metadata
 * (`dishName`, `cuisine`, `vegType`, and optional deterministic slot `seedIndex`).
 * Never alters menu pricing, allergen tags, or availability; labels images transparently
 * as representative category photography.
 */
export function resolveFoodPhoto(params: {
  dishName?: string | null;
  cuisine?: string | null;
  vegType?: 'veg' | 'egg' | 'nonveg' | string | null;
  seedIndex?: number;
}): FoodPhotoAsset {
  const name = (params.dishName ?? '').toLowerCase();
  const cuisine = (params.cuisine ?? '').toLowerCase();
  const isNonVeg = params.vegType === 'nonveg';

  // Exact dish keyword classification first
  if (/\b(dosa|uttapam)\b/.test(name)) return FOOD_ASSETS.southIndianDosa;
  if (/\b(idli|vada(?!\s+pav)|upma|pongal|lemon rice|curd rice|sambar)\b/.test(name)) {
    return FOOD_ASSETS.southIndianTiffin;
  }
  if (/\bbiryani\b/.test(name)) {
    return isNonVeg || /\b(chicken|mutton|fish|prawn)\b/.test(name)
      ? FOOD_ASSETS.biryaniNonVeg
      : FOOD_ASSETS.biryaniVeg;
  }
  if (/\b(prawn|fish|crab|surmai|pomfret|seafood|malabar)\b/.test(name)) {
    return FOOD_ASSETS.seafoodCoastal;
  }
  if (/\b(gulab jamun|rasmalai|halwa|kheer|jalebi|custard|payasam|brownie|laddu|barfi)\b/.test(name)) {
    return FOOD_ASSETS.indianDesserts;
  }
  if (/\b(hakka|noodles|manchurian|fried rice|schezwan|chilli paneer|chilli chicken|momo)\b/.test(name)) {
    return FOOD_ASSETS.indoChinese;
  }
  if (/\b(pav bhaji|vada pav|samosa|chaat|pani puri|bhel|sev puri|kathi roll|roll)\b/.test(name)) {
    return FOOD_ASSETS.streetFood;
  }
  if (/\b(quinoa|salad|oats|khichdi|sprouts|bowl|smoothie)\b/.test(name)) {
    return FOOD_ASSETS.healthyBowl;
  }
  if (/\b(kadai paneer|paneer tikka|chilli paneer|shahi paneer)\b/.test(name)) {
    return FOOD_ASSETS.paneerSpecialty;
  }
  if (/\b(butter chicken|tandoori|rogan josh|chicken|mutton|keema)\b/.test(name) || isNonVeg) {
    if (cuisine.includes('biryani')) return FOOD_ASSETS.biryaniNonVeg;
    if (cuisine.includes('seafood')) return FOOD_ASSETS.seafoodCoastal;
    if (cuisine.includes('chinese')) return FOOD_ASSETS.indoChinese;
    return FOOD_ASSETS.northIndianNonVeg;
  }
  if (/\bpaneer\b/.test(name)) {
    return FOOD_ASSETS.paneerSpecialty;
  }

  // Cuisine fallback with alternating visual variety across same-cuisine listings
  const seed = Math.abs(params.seedIndex ?? 0);
  if (cuisine.includes('south indian')) {
    return seed % 2 === 0 ? FOOD_ASSETS.southIndianDosa : FOOD_ASSETS.southIndianTiffin;
  }
  if (cuisine.includes('north indian')) {
    return seed % 2 === 0 ? FOOD_ASSETS.northIndianVeg : FOOD_ASSETS.paneerSpecialty;
  }
  if (cuisine.includes('biryani')) return FOOD_ASSETS.biryaniVeg;
  if (cuisine.includes('street food')) return FOOD_ASSETS.streetFood;
  if (cuisine.includes('chinese')) return FOOD_ASSETS.indoChinese;
  if (cuisine.includes('desserts')) return FOOD_ASSETS.indianDesserts;
  if (cuisine.includes('healthy')) return FOOD_ASSETS.healthyBowl;
  if (cuisine.includes('seafood')) return FOOD_ASSETS.seafoodCoastal;

  return FOOD_ASSETS.northIndianVeg;
}

export const HERO_SHOWCASE_PHOTOS: readonly {
  title: string;
  subtitle: string;
  cuisine: string;
  asset: FoodPhotoAsset;
}[] = [
  {
    title: 'Mysore Masala Dosa',
    subtitle: 'Crispy South Indian classics',
    cuisine: 'South Indian',
    asset: FOOD_ASSETS.southIndianDosa,
  },
  {
    title: 'Dum Handi Biryani',
    subtitle: 'Saffron basmati & whole spices',
    cuisine: 'Biryani',
    asset: FOOD_ASSETS.biryaniVeg,
  },
  {
    title: 'Kadai Paneer & Dal',
    subtitle: 'Rich North Indian comfort',
    cuisine: 'North Indian',
    asset: FOOD_ASSETS.northIndianVeg,
  },
  {
    title: 'Hot Samosas & Pav Bhaji',
    subtitle: 'Freshly toasted street favourites',
    cuisine: 'Street Food',
    asset: FOOD_ASSETS.streetFood,
  },
  {
    title: 'Spiced Quinoa & Paneer Bowl',
    subtitle: 'Clean balanced nourishment',
    cuisine: 'Healthy',
    asset: FOOD_ASSETS.healthyBowl,
  },
  {
    title: 'Gulab Jamun & Rasmalai',
    subtitle: 'Warm saffron mithai platters',
    cuisine: 'Desserts',
    asset: FOOD_ASSETS.indianDesserts,
  },
];
