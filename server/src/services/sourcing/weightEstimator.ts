export type SourcingCategoryKey =
  | 'WOMENS_CLOTHING'
  | 'WOMENS_SHOES'
  | 'WOMENS_ACCESSORIES'
  | 'MENS_CLOTHING'
  | 'MENS_SHOES'
  | 'MENS_ACCESSORIES';

export type WeightStatus = 'VERIFIED' | 'ESTIMATED';

export interface WeightEstimateResult {
  weightKg: number;
  weightStatus: WeightStatus;
  basis: string;
}

interface WeightRule {
  keywords: string[];
  weightKg: number;
  packagingKg: number;
  label: string;
}

const KEYWORD_RULES: WeightRule[] = [
  { keywords: ['winter coat', 'down jacket', 'puffer', 'trench coat', 'wool coat', 'overcoat', '羽绒服', '大衣', '棉服'], weightKg: 1.15, packagingKg: 0.1, label: 'Heavy coat/outerwear' },
  { keywords: ['boot', 'boots', 'martin boot', 'chelsea', '马丁靴', '靴子'], weightKg: 1.15, packagingKg: 0.2, label: 'Boots with box' },
  { keywords: ['basketball shoe', 'high-top', 'high top', 'chunky sneaker', 'dad shoe', '厚底', '老爹鞋', '篮球鞋'], weightKg: 1.05, packagingKg: 0.18, label: 'Heavy/chunky sneakers with box' },
  { keywords: ['sneaker', 'running shoe', 'trainer', 'sports shoe', 'canvas shoe', '运动鞋', '跑鞋', '板鞋', '休闲鞋'], weightKg: 0.85, packagingKg: 0.15, label: 'Standard sneakers with box' },
  { keywords: ['loafer', 'oxford', 'derby', 'dress shoe', 'leather shoe', '皮鞋', '乐福鞋'], weightKg: 0.9, packagingKg: 0.18, label: 'Structured leather shoes with box' },
  { keywords: ['heel', 'heels', 'pump', 'wedge', '高跟鞋'], weightKg: 0.65, packagingKg: 0.15, label: 'Heels with box' },
  { keywords: ['sandal', 'slipper', 'flip-flop', 'slide', 'flat', 'mule', '凉鞋', '拖鞋', '单鞋'], weightKg: 0.45, packagingKg: 0.1, label: 'Lightweight sandals/flats' },
  { keywords: ['jeans', 'denim pants', 'cargo pants', 'wide leg pants', '牛仔裤', '工装裤'], weightKg: 0.62, packagingKg: 0.06, label: 'Denim/cargo pants' },
  { keywords: ['jacket', 'blazer', 'hoodie', 'sweatshirt', 'cardigan', 'sweater', 'knitwear', '夹克', '西装', '卫衣', '毛衣'], weightKg: 0.58, packagingKg: 0.06, label: 'Jacket/hoodie/knitwear' },
  { keywords: ['trouser', 'pants', 'jogger', 'chino', 'skirt', '休闲裤', '长裤', '裙子'], weightKg: 0.45, packagingKg: 0.05, label: 'Trousers/skirt' },
  { keywords: ['dress', 'maxi dress', 'kurti', 'gown', 'jumpsuit', '连衣裙', '长裙'], weightKg: 0.42, packagingKg: 0.05, label: 'Dress/kurti' },
  { keywords: ['shirt', 'blouse', 'polo', 'linen shirt', '衬衫', '衬衣'], weightKg: 0.28, packagingKg: 0.04, label: 'Shirt/blouse' },
  { keywords: ['t-shirt', 'tee', 'top', 'tank', 'camisole', 'crop top', 'T恤', '短袖', '上衣', '背心'], weightKg: 0.22, packagingKg: 0.04, label: 'Lightweight T-shirt/top' },
  { keywords: ['backpack', 'travel bag', 'laptop bag', 'duffle', '双肩包', '背包'], weightKg: 0.72, packagingKg: 0.08, label: 'Backpack' },
  { keywords: ['handbag', 'tote', 'shoulder bag', 'crossbody', 'purse', 'satchel', '手提包', '托特包', '斜挎包', '单肩包'], weightKg: 0.52, packagingKg: 0.08, label: 'Handbag/tote/crossbody' },
  { keywords: ['wallet', 'card holder', 'clutch', '钱包', '卡包'], weightKg: 0.16, packagingKg: 0.04, label: 'Wallet/card holder' },
  { keywords: ['belt', 'leather belt', '腰带', '皮带'], weightKg: 0.2, packagingKg: 0.04, label: 'Belt' },
  { keywords: ['sunglass', 'glasses', 'eyewear', '太阳镜', '墨镜'], weightKg: 0.12, packagingKg: 0.05, label: 'Sunglasses with case' },
  { keywords: ['watch', 'wristwatch', '手表', '腕表'], weightKg: 0.14, packagingKg: 0.06, label: 'Watch with box' },
  { keywords: ['scarf', 'shawl', 'cap', 'hat', 'beanie', '丝巾', '围巾', '帽子'], weightKg: 0.14, packagingKg: 0.03, label: 'Scarf/hat/cap' },
  { keywords: ['earring', 'necklace', 'bracelet', 'ring', 'hair clip', 'jewelry', '耳环', '项链', '手链', '戒指', '发夹'], weightKg: 0.08, packagingKg: 0.04, label: 'Lightweight jewelry/accessory' },
];

const CATEGORY_DEFAULTS: Record<SourcingCategoryKey, { weightKg: number; label: string }> = {
  WOMENS_CLOTHING: { weightKg: 0.35, label: 'Default women clothing estimate' },
  WOMENS_SHOES: { weightKg: 0.75, label: 'Default women footwear estimate (with box)' },
  WOMENS_ACCESSORIES: { weightKg: 0.2, label: 'Default women accessory estimate' },
  MENS_CLOTHING: { weightKg: 0.4, label: 'Default men clothing estimate' },
  MENS_SHOES: { weightKg: 0.95, label: 'Default men footwear estimate (with box)' },
  MENS_ACCESSORIES: { weightKg: 0.22, label: 'Default men accessory estimate' },
};

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function estimateProductWeight(input: {
  title: string;
  description?: string;
  categoryKey: SourcingCategoryKey;
  supplierWeightGrams?: number | null;
  aiEstimatedWeightKg?: number | null;
}): WeightEstimateResult {
  if (
    typeof input.supplierWeightGrams === 'number' &&
    Number.isFinite(input.supplierWeightGrams) &&
    input.supplierWeightGrams >= 10 &&
    input.supplierWeightGrams <= 20_000
  ) {
    return {
      weightKg: round3(input.supplierWeightGrams / 1000),
      weightStatus: 'VERIFIED',
      basis: `Supplier-provided weight (${input.supplierWeightGrams}g)`,
    };
  }

  if (
    typeof input.aiEstimatedWeightKg === 'number' &&
    Number.isFinite(input.aiEstimatedWeightKg) &&
    input.aiEstimatedWeightKg >= 0.03 &&
    input.aiEstimatedWeightKg <= 15
  ) {
    return {
      weightKg: round3(input.aiEstimatedWeightKg),
      weightStatus: 'ESTIMATED',
      basis: 'AI product & material estimate (includes light packaging)',
    };
  }

  const haystack = `${input.title} ${input.description ?? ''}`.toLowerCase();
  for (const rule of KEYWORD_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw.toLowerCase()))) {
      return {
        weightKg: round3(rule.weightKg + rule.packagingKg),
        weightStatus: 'ESTIMATED',
        basis: `${rule.label} (${rule.weightKg} kg item + ${rule.packagingKg} kg packaging)`,
      };
    }
  }

  const fallback = CATEGORY_DEFAULTS[input.categoryKey];
  return {
    weightKg: fallback.weightKg,
    weightStatus: 'ESTIMATED',
    basis: fallback.label,
  };
}
