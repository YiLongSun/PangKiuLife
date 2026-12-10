// 職業: 為了公平, 職業 "不影響錢", 只影響能不能去練球.
// satOT    = 一年平均因加班錯過幾次週六練球
// sunOT    = 一年平均因加班錯過幾場週日比賽
// pressure = 事業壓力 (越高, 不加班時事業越容易下滑)
// special  = 職業專屬事件 id (見 events.js)
export const JOBS = [
  { id: 'eng', name: '工程師', satOT: 6, sunOT: 2, pressure: 1.2, special: 'quake', desc: '地震一來就要回公司顧機台' },
  { id: 'doc', name: '醫師', satOT: 8, sunOT: 3, pressure: 1.3, special: 'oncall', desc: '值班表比賽程表還重要' },
  { id: 'teacher', name: '老師', satOT: 3, sunOT: 1, pressure: 0.8, special: 'exam', desc: '寒暑假是天堂, 段考週是地獄' },
  { id: 'cpa', name: '會計師', satOT: 6, sunOT: 2, pressure: 1.1, special: 'tax', desc: '報稅季 (5 月) 整個月消失' },
  { id: 'sales', name: '業務', satOT: 5, sunOT: 3, pressure: 1.0, special: 'client', desc: '客戶一通電話, 週末就沒了' },
  { id: 'shop', name: '自己開店', satOT: 7, sunOT: 2, pressure: 1.0, special: 'shop', desc: '自己當老闆, 店休才能打球' },
  { id: 'phd', name: '博士生', satOT: 4, sunOT: 1, pressure: 0.9, special: 'advisor', desc: '老闆說週六 meeting, 就是週六 meeting' },
];

export const POSITIONS = [
  { id: 'C', name: '捕手', adj: 9 },
  { id: 'SS', name: '游擊手', adj: 7 },
  { id: '2B', name: '二壘手', adj: 3 },
  { id: 'CF', name: '中外野手', adj: 3 },
  { id: '3B', name: '三壘手', adj: 2 },
  { id: 'RF', name: '右外野手', adj: -5 },
  { id: 'LF', name: '左外野手', adj: -7 },
  { id: '1B', name: '一壘手', adj: -10 },
];
// adj = WAR 的守位調整 (每 162 場的分數, 參考 MLB 的做法), 越難守的位置加越多

// 每年的出賽定位
export const ROLES = [
  { id: 'TW', name: '二刀流', desc: '投也打, 兩邊都練, 兩邊都累' },
  { id: 'P', name: '專心投球', desc: '只投球, 投球能力練得比較快' },
  { id: 'F', name: '專心守備打擊', desc: '只當野手, 打擊與守備練得比較快' },
];

// 平日晚上的主軸 (每年選一個). 每個選擇都有得有失, fx 的格式和事件卡一樣.
// (除了加班, 其他選項都會讓事業依職業壓力再往下掉一點)
export const EVENINGS = [
  { id: 'ot', name: '加班衝事業', desc: '事業 +10, 週末比較不會被叫回公司 / 感情 -8, 心情 -4', fx: { career: 10, aff: -8, mood: -4 } },
  { id: 'gym', name: '上健身房', desc: '有機會體力, 力量 +1, 35 歲後比較不會受傷 / 感情 -5', fx: { aff: -5 } },
  { id: 'cage', name: '打擊場 / 自主練球', desc: '比較容易多拿練球骰 / 感情 -8, 心情 -3', fx: { aff: -8, mood: -3 } },
  { id: 'love', name: '陪另一半 / 家人', desc: '感情 +15, 週末比較不用約會 / 隊友感情 -5', fx: { aff: 15, rapport: -5 } },
  { id: 'chill', name: '在家耍廢', desc: '心情 +10 / 什麼都沒進步, 感情 -3', fx: { mood: 10, aff: -3 } },
];
