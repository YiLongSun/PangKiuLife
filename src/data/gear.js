// 裝備: 品牌, 價格, 等級. 買裝備會讓心情變好, 也會讓隊友羨慕.
export const BRANDS = [
  'Mizuno', 'Zett', 'Atmos', 'New Balance', 'Asics', 'Rawlings', 'Wilson', 'Nike', 'Jordan',
  'XANAX', 'Ryu', '久保田', 'SSK', 'HATAKEYAMA', 'Teppen', 'D-Quest', 'UA', 'Adidas', '錢德',
  'Victus', 'Marucci',
];

// 手套偏好的品牌 (球棒另外一組), 讓商店看起來比較真實
export const GLOVE_BRANDS = ['Mizuno', 'Zett', 'Atmos', 'Asics', 'Rawlings', 'Wilson', 'Nike', 'Jordan', 'XANAX', 'Ryu', '久保田', 'SSK', 'HATAKEYAMA', 'Teppen', 'D-Quest', 'UA', 'Adidas', '錢德'];
export const BAT_BRANDS = ['Mizuno', 'Zett', 'New Balance', 'Asics', 'Rawlings', 'Wilson', 'Nike', 'XANAX', 'SSK', 'UA', 'Adidas', 'Victus', 'Marucci', 'D-Quest'];

export const GEAR = {
  glove: { name: '手套', min: 2500, max: 20000 },
  bat: { name: '球棒', min: 1500, max: 9000 },
};

// 等級依 "在價格區間的位置" 決定
export const GRADES = ['入門', '中階', '高階', '頂級', '傳說'];
export function gearGrade(type, price) {
  const g = GEAR[type];
  const r = (price - g.min) / (g.max - g.min);
  if (r >= 0.9) return 4;
  if (r >= 0.65) return 3;
  if (r >= 0.4) return 2;
  if (r >= 0.15) return 1;
  return 0;
}

// 可以貼到 LINE 群炫耀的門檻
export const SHOWOFF_PRICE = 6000;

const GLOVE_MODELS = ['硬式內野手套', '外野手套', '捕手手套', '一壘手套', '投手手套', '限定配色手套', '職人手工手套'];
const BAT_MODELS = ['木棒', '楓木棒', '樺木棒', '鋁棒', '複合棒', '職業同款木棒'];

export function makeItem(type, rng, priceOverride) {
  const g = GEAR[type];
  const brand = rng.pick(type === 'glove' ? GLOVE_BRANDS : BAT_BRANDS);
  const model = rng.pick(type === 'glove' ? GLOVE_MODELS : BAT_MODELS);
  // 價格分布偏向中低價, 高價品比較少見
  const r = priceOverride ?? Math.pow(rng.R(), 1.6);
  const price = Math.round((g.min + (g.max - g.min) * r) / 100) * 100;
  return { type, brand, model, price, grade: gearGrade(type, price) };
}

export function itemName(it) {
  return `${it.brand} ${it.model}`;
}
