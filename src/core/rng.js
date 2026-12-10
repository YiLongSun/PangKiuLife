// 種子化亂數 (mulberry32). 同一組種子 + 同樣的選擇 = 同一段人生.
// 亂數狀態存在 state.rng 裡, 所以存檔/讀檔後也能接續同一條亂數序列.

export function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

export function randomSeed() {
  return Math.random().toString(36).slice(2, 8);
}

// 回傳一組綁定在 state 上的亂數工具, 每次取值都會更新 state.rng
export function rngOf(state) {
  const R = () => {
    let t = (state.rng = (state.rng + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const chance = (p) => R() < p; // p: 0~1
  const normal = (sd = 1) => ((R() + R() + R() + R() - 2) / 1.15) * sd;
  const poisson = (lambda) => {
    const L = Math.exp(-Math.max(0.1, lambda));
    let k = 0, p = 1;
    do { k++; p *= R(); } while (p > L);
    return k - 1;
  };
  const weighted = (arr, w = (x) => x.weight ?? 1) => {
    const total = arr.reduce((s, x) => s + w(x), 0);
    let r = R() * total;
    for (const x of arr) { r -= w(x); if (r <= 0) return x; }
    return arr[arr.length - 1];
  };
  return { R, ri, pick, chance, normal, poisson, weighted };
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
