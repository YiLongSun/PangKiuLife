// ★★★ 客製化從這裡開始 ★★★
// 球隊, 隊友, 聯盟, 費用. 改文字就好, 記得字串用單引號 ' ' 包起來, 每項後面加逗號.

export const TEAM = {
  name: '美樂鷹',
  city: '新竹',
  homeField: '新竹的球場',     // 主場名稱
  practiceDay: '週六',          // 固定練球日
  gameDay: '週日',              // 比賽日
  rating: 45,                   // 球隊整體實力 (20~80 量表, 45 = 聯盟平均)
};

// 費用與預算 (為了公平, 每個人每月能花在棒球的錢都一樣)
export const MONEY = {
  joinFee: 1000,       // 入隊費 (只有第一年)
  yearFee: 1000,       // 年費
  monthlyBudget: 1500, // 每月可以花在棒球的錢
};

// 賽程
export const SCHEDULE = {
  leagueGames: 20,   // 聯賽
  intraGames: 7,     // 隊內賽
  practices: 52,     // 一年的週六練球次數
};

export const START_AGE = 25;
export const MAX_AGE = 45;

// 隊友名單. tag = 這個人的梗, 會出現在每季的花絮裡. 要改梗直接改文字就好.
export const TEAMMATES = [
  { name: '小西瓜', tag: '夏天練球一定會切一顆西瓜分給大家' },
  { name: '夜王', tag: '只要是夜間比賽就像換了一個人' },
  { name: '大樹', tag: '往一壘一站就是一棵大樹, 暴傳都接得到' },
  { name: '血郭', tag: '每次撲壘都掛彩, 但從來不肯下場' },
  { name: '部長', tag: '球隊大小事都歸他管, 包括誰還沒繳年費' },
  { name: '旅長', tag: '賽前精神喊話第一名, 開口就是 "全軍出擊"' },
  { name: '守備皇帝', tag: '滾地球只要往他那邊滾, 全隊就放心了' },
  { name: '頂哥', tag: '頂著大太陽也要練到最後一個走' },
  { name: '雷包兄弟', tag: '兩兄弟同時上場, 沒人猜得到今天是誰爆發' },
  { name: '貓男', tag: '撲接像貓一樣敏捷, 不見人影的時候也像貓' },
  { name: '雪蔣', tag: '寒流來也穿短袖練球' },
  { name: '小玉', tag: '休息區加油聲最大的開心果' },
  { name: '碗公', tag: '賽後聚餐一定要吃完一碗公的飯' },
];

// 聯賽對手. rating 用 20~80 量表, 45 = 平均.
export const LEAGUE = {
  name: '新竹右岸棒球聯賽',
  opponents: [
    { name: '竹東猴', rating: 47 },
    { name: '竹科工程獅', rating: 46 },
    { name: '香山海豹', rating: 43 },
    { name: '竹北巨人', rating: 50 },
    { name: '司馬庫斯獵人', rating: 48 },
  ],
};
