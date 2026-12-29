export interface CategoryImageSpec {
  key: string;
  label: string;
  slug: string;
  imageUrl: string;
  keywords: readonly string[];
}

export const CANONICAL_CATEGORY_SPECS: readonly CategoryImageSpec[] = [
  {
    key: 'Wallets & Purses',
    label: 'Wallets & Purses',
    slug: 'wallets-and-purses',
    imageUrl: '/images/categories/wallets-and-purses.jpg',
    keywords: ['wallet', 'purse', 'bifold', 'billfold', 'coin', 'clutch', 'pouch'],
  },
  {
    key: 'Mobile Phones',
    label: 'Mobile Phones',
    slug: 'mobile-phones',
    imageUrl: '/images/categories/mobile-phones.jpg',
    keywords: ['phone', 'mobile', 'smartphone', 'iphone', 'android', 'pixel', 'galaxy', 'oneplus', 'handset'],
  },
  {
    key: 'Laptops & Tablets',
    label: 'Laptops & Tablets',
    slug: 'laptops-and-tablets',
    imageUrl: '/images/categories/laptops-and-tablets.jpg',
    keywords: ['laptop', 'tablet', 'macbook', 'thinkpad', 'notebook pc', 'ultrabook', 'ipad', 'chromebook', 'stand', 'sleeve'],
  },
  {
    key: 'Watches',
    label: 'Watches',
    slug: 'watches',
    imageUrl: '/images/categories/watches.jpg',
    keywords: ['watch', 'smartwatch', 'wristwatch', 'timepiece', 'chronograph', 'fitbit'],
  },
  {
    key: 'Jewellery',
    label: 'Jewellery',
    slug: 'jewellery',
    imageUrl: '/images/categories/jewellery.jpg',
    keywords: ['jewellery', 'jewelry', 'ring', 'necklace', 'bracelet', 'earring', 'chain', 'pendant', 'bangle', 'gold', 'silver'],
  },
  {
    key: 'Bags & Backpacks',
    label: 'Bags & Backpacks',
    slug: 'bags-and-backpacks',
    imageUrl: '/images/categories/bags-and-backpacks.jpg',
    keywords: ['bag', 'backpack', 'daypack', 'rucksack', 'satchel', 'messenger', 'tote', 'handbag', 'duffel', 'sling'],
  },
  {
    key: 'Keys & Keychains',
    label: 'Keys & Keychains',
    slug: 'keys-and-keychains',
    imageUrl: '/images/categories/keys-and-keychains.jpg',
    keywords: ['key', 'keys', 'keychain', 'keyring', 'fob', 'keyset', 'padlock'],
  },
  {
    key: 'Eyeglasses',
    label: 'Eyeglasses',
    slug: 'eyeglasses',
    imageUrl: '/images/categories/eyeglasses.jpg',
    keywords: ['eyeglass', 'eyeglasses', 'glasses', 'spectacle', 'spectacles', 'sunglass', 'sunglasses', 'eyewear', 'reading', 'frame'],
  },
  {
    key: 'Books & Notebooks',
    label: 'Books & Notebooks',
    slug: 'books-and-notebooks',
    imageUrl: '/images/categories/books-and-notebooks.jpg',
    keywords: ['book', 'books', 'notebook', 'diary', 'journal', 'organizer', 'planner', 'textbook', 'binder', 'register'],
  },
  {
    key: 'Documents & Certificates',
    label: 'Documents & Certificates',
    slug: 'documents-and-certificates',
    imageUrl: '/images/categories/documents-and-certificates.jpg',
    keywords: ['document', 'documents', 'certificate', 'folder', 'file', 'passport', 'marksheet', 'transcript', 'blueprint', 'drawing roll', 'paper'],
  },
  {
    key: 'ID Cards',
    label: 'ID Cards',
    slug: 'id-cards',
    imageUrl: '/images/categories/id-cards.jpg',
    keywords: ['id card', 'identity', 'badge', 'lanyard', 'access card', 'rfid', 'student id', 'employee id', 'license'],
  },
  {
    key: 'ATM & Credit Cards',
    label: 'ATM & Credit Cards',
    slug: 'atm-credit-cards',
    imageUrl: '/images/categories/atm-credit-cards.jpg',
    keywords: ['atm', 'credit card', 'debit card', 'bank card', 'visa', 'mastercard', 'rupay', 'card sleeve', 'card holder'],
  },
  {
    key: 'Earphones & Headphones',
    label: 'Earphones & Headphones',
    slug: 'earphones-and-headphones',
    imageUrl: '/images/categories/earphones-and-headphones.jpg',
    keywords: ['earphone', 'earphones', 'earbud', 'earbuds', 'airpods', 'headphone', 'headphones', 'headset', 'buds'],
  },
  {
    key: 'Chargers & Cables',
    label: 'Chargers & Cables',
    slug: 'chargers-and-cables',
    imageUrl: '/images/categories/chargers-and-cables.jpg',
    keywords: ['charger', 'chargers', 'cable', 'cables', 'adapter', 'usb-c', 'usb', 'cord', 'wire', 'plug'],
  },
  {
    key: 'Power Banks',
    label: 'Power Banks',
    slug: 'power-banks',
    imageUrl: '/images/categories/power-banks.jpg',
    keywords: ['power bank', 'powerbank', 'battery pack', 'portable charger', 'mah'],
  },
  {
    key: 'Cameras',
    label: 'Cameras',
    slug: 'cameras',
    imageUrl: '/images/categories/cameras.jpg',
    keywords: ['camera', 'cameras', 'dslr', 'mirrorless', 'lens', 'gopro', 'camcorder', 'tripod'],
  },
  {
    key: 'Electronic Accessories',
    label: 'Electronic Accessories',
    slug: 'electronic-accessories',
    imageUrl: '/images/categories/electronic-accessories.jpg',
    keywords: ['electronic', 'calculator', 'mouse', 'keyboard', 'pendrive', 'flash drive', 'hard disk', 'ssd', 'stylus', 'remote', 'gadget'],
  },
  {
    key: 'Clothing & Footwear',
    label: 'Clothing & Footwear',
    slug: 'clothing-and-footwear',
    imageUrl: '/images/categories/clothing-and-footwear.jpg',
    keywords: ['clothing', 'footwear', 'jacket', 'coat', 'shirt', 'hoodie', 'sweater', 'scarf', 'cap', 'hat', 'shoe', 'shoes', 'sneaker', 'apparel'],
  },
  {
    key: 'Water Bottles',
    label: 'Water Bottles',
    slug: 'water-bottles',
    imageUrl: '/images/categories/water-bottles.jpg',
    keywords: ['water bottle', 'bottle', 'flask', 'thermos', 'hydro flask', 'tumbler', 'sipper'],
  },
  {
    key: 'Toys',
    label: 'Toys',
    slug: 'toys',
    imageUrl: '/images/categories/toys.jpg',
    keywords: ['toy', 'toys', 'plush', 'teddy', 'doll', 'lego', 'game', 'puzzle'],
  },
  {
    key: 'Umbrellas',
    label: 'Umbrellas',
    slug: 'umbrellas',
    imageUrl: '/images/categories/umbrellas.jpg',
    keywords: ['umbrella', 'umbrellas', 'parasol'],
  },
  {
    key: 'Luggage',
    label: 'Luggage',
    slug: 'luggage',
    imageUrl: '/images/categories/luggage.jpg',
    keywords: ['luggage', 'suitcase', 'trolley', 'trunk', 'briefcase', 'carry-on'],
  },
  {
    key: 'Sports Equipment',
    label: 'Sports Equipment',
    slug: 'sports-equipment',
    imageUrl: '/images/categories/sports-equipment.jpg',
    keywords: ['sport', 'sports', 'racket', 'racquet', 'cricket', 'bat', 'ball', 'badminton', 'tennis', 'football', 'basketball', 'gym'],
  },
  {
    key: 'Vehicle Accessories',
    label: 'Vehicle Accessories',
    slug: 'vehicle-accessories',
    imageUrl: '/images/categories/vehicle-accessories.jpg',
    keywords: ['vehicle', 'helmet', 'dashcam', 'glove', 'riding', 'car', 'bike', 'scooter', 'motorcycle'],
  },
  {
    key: 'Other',
    label: 'Other',
    slug: 'other',
    imageUrl: '/images/categories/other.jpg',
    keywords: ['other', 'miscellaneous', 'personal'],
  },
] as const;

export const CANONICAL_ITEM_CATEGORIES = CANONICAL_CATEGORY_SPECS.map((c) => c.label);

export const LEGACY_ITEM_CATEGORIES = [
  'Electronics',
  'Wallet & IDs',
  'Keys & Access Cards',
  'Bags & Luggage',
  'Jewelry & Watches',
  'Clothing & Eyewear',
  'Documents',
] as const;

export const ALL_SUPPORTED_CATEGORIES: readonly string[] = [
  ...CANONICAL_ITEM_CATEGORIES,
  ...LEGACY_ITEM_CATEGORIES,
];

const SPEC_BY_KEY = new Map<string, CategoryImageSpec>(
  CANONICAL_CATEGORY_SPECS.map((spec) => [spec.key.toLowerCase(), spec]),
);

const LEGACY_DEFAULT_KEY: Record<string, string> = {
  'wallet & ids': 'Wallets & Purses',
  'wallets & bags': 'Wallets & Purses',
  electronics: 'Electronic Accessories',
  'keys & access cards': 'Keys & Keychains',
  'bags & luggage': 'Bags & Backpacks',
  'jewelry & watches': 'Jewellery',
  'clothing & eyewear': 'Clothing & Footwear',
  documents: 'Documents & Certificates',
};

export interface CategoryFallbackResult {
  url: string;
  categoryLabel: string;
  slug: string;
}

const findSpecByKeywords = (text: string): CategoryImageSpec | null => {
  const normalized = text.toLowerCase().trim();
  if (!normalized) return null;
  for (const spec of CANONICAL_CATEGORY_SPECS) {
    if (spec.key === 'Other') continue;
    for (const kw of spec.keywords) {
      if (normalized.includes(kw)) {
        return spec;
      }
    }
  }
  return null;
};

/**
 * Resolves a realistic illustrative category fallback image for any item lacking
 * an uploaded photograph. Returns `null` if no relevant category matches, so UI
 * components can render a clean "No Photo Available" state instead of fake visuals.
 */
export const resolveCategoryFallbackImage = (
  category?: string | null,
  titleHint?: string | null,
): CategoryFallbackResult | null => {
  const catRaw = (category ?? '').trim();
  const catLower = catRaw.toLowerCase();
  const hintLower = (titleHint ?? '').trim().toLowerCase();

  if (!catLower && !hintLower) {
    return null;
  }

  // 1. Exact canonical match — allow title hint only when broad 'Other' or composite category is used
  const exactSpec = SPEC_BY_KEY.get(catLower);
  if (exactSpec) {
    if (exactSpec.key === 'Other' && hintLower) {
      const refined = findSpecByKeywords(hintLower);
      if (refined) {
        return {
          url: refined.imageUrl,
          categoryLabel: refined.label,
          slug: refined.slug,
        };
      }
    }
    return {
      url: exactSpec.imageUrl,
      categoryLabel: exactSpec.label,
      slug: exactSpec.slug,
    };
  }

  // 2. Legacy multi-concept category -> refine using item title keywords first, then legacy default
  const legacyDefault = LEGACY_DEFAULT_KEY[catLower];
  if (legacyDefault) {
    if (hintLower) {
      const refined = findSpecByKeywords(hintLower);
      if (refined) {
        return {
          url: refined.imageUrl,
          categoryLabel: refined.label,
          slug: refined.slug,
        };
      }
    }
    const spec = SPEC_BY_KEY.get(legacyDefault.toLowerCase());
    if (spec) {
      return {
        url: spec.imageUrl,
        categoryLabel: spec.label,
        slug: spec.slug,
      };
    }
  }

  // 3. Automatic handling for any newly added / custom category names via keyword match
  const matchedByCat = findSpecByKeywords(catLower);
  if (matchedByCat) {
    return {
      url: matchedByCat.imageUrl,
      categoryLabel: matchedByCat.label,
      slug: matchedByCat.slug,
    };
  }

  if (hintLower) {
    const matchedByHint = findSpecByKeywords(hintLower);
    if (matchedByHint) {
      return {
        url: matchedByHint.imageUrl,
        categoryLabel: matchedByHint.label,
        slug: matchedByHint.slug,
      };
    }
  }

  if (catLower === 'other' || catLower === 'misc' || catLower === 'miscellaneous') {
    const otherSpec = SPEC_BY_KEY.get('other')!;
    return {
      url: otherSpec.imageUrl,
      categoryLabel: otherSpec.label,
      slug: otherSpec.slug,
    };
  }

  return null;
};
