// 事件卡. 每年會抽: 練球卡 1 張, 比賽卡 1 張, LINE 群卡 1 張, 生活卡 1 張.
//
// 卡片格式:
//   id: 不能重複, cat: practice | game | line | life
//   title, text: 標題與內容. 可用 {me} 你的名字, {mate} 隨機隊友, {gf} 另一半, {team} 隊名
//   when(s): 出現條件 (可省略), weight: 出現權重 (預設 1)
//   choices: 選項. 每個選項:
//     label: 按鈕文字, odds: 成功率 (0~1 的數字, 或 (s)=>數字, 省略 = 一定成功)
//     good / bad: { fx: {...}, msg: '結果文字' }
//
// fx 可以用的欄位:
//   mood 心情, career 事業, aff 感情, rapport 隊友感情, pts 練球點數
//   ab: { con: 1, ... } 能力, missPractice 錯過練球次數, missGame 錯過比賽場數
//   injury: { name, weeks, chronic }, promise: 1 (在群組回 "買")

// 精神喊話 / 氣氛隊友 的成功率: 看你上一季的場上表現 (form 0~1) 和隊友感情
const talkOdds = (s) => Math.min(0.9, 0.2 + s.p.form * 0.6 + (s.p.rapport - 50) / 250);
const funOdds = (s) => Math.min(0.9, 0.35 + s.p.form * 0.3 + (s.p.rapport - 50) / 150);

const isJob = (id) => (s) => s.p.jobId === id;
const hasPartner = (s) => !!s.p.partner;
const married = (s) => !!(s.p.partner && s.p.partner.married);
const babyUnder1 = (s) => s.p.kids.some((y) => s.year - y < 1);

export const EVENTS = [
  // ========== 練球 (週六) ==========
  {
    id: 'pr-batting', cat: 'practice', title: '週六打擊練習',
    text: '今天餵球的是 {mate}, 球速忽快忽慢, 你決定...',
    choices: [
      { label: '加練 100 球, 修正揮棒', odds: 0.4, good: { fx: { pts: 4, ab: { con: 1 } }, msg: '手起水泡, 但揮棒軌跡越來越順.' }, bad: { fx: { pts: 1, injury: { name: '手腕扭傷', weeks: 2 } }, msg: '練太兇, 手腕扭到了.' } },
      { label: '照表操課', odds: 0.65, good: { fx: { pts: 2 }, msg: '穩穩地練完一輪.' }, bad: { fx: {}, msg: '今天手感很差, 什麼都打不到.' } },
      { label: '邊打邊聊天', odds: 0.85, good: { fx: { pts: 1, rapport: 4 }, msg: '練球效果普通, 但跟大家聊得很開心.' }, bad: { fx: { rapport: -2 }, msg: '被隊長念: "要聊去旁邊聊."' } },
    ],
  },
  {
    id: 'pr-fielding', cat: 'practice', title: '守備特訓',
    text: '隊長說今天要練雙殺, 一人接 50 顆滾地球.',
    when: (s) => s.p.role !== 'P',
    choices: [
      { label: '撲接每一顆球', odds: 0.4, good: { fx: { pts: 3, ab: { fld: 2 } }, msg: '你全身是土, 守備明顯變好了.' }, bad: { fx: { injury: { name: '肩膀挫傷', weeks: 3 } }, msg: '撲接撞到肩膀, 痛到舉不起來.' } },
      { label: '確實接好就好', odds: 0.7, good: { fx: { pts: 2, ab: { fld: 1 } }, msg: '基本動作越來越扎實.' }, bad: { fx: {}, msg: '漏了好幾顆, 被大家笑.' } },
      { label: '在旁邊撿球', odds: 0.9, good: { fx: { pts: 1 }, msg: '撿球也是一種貢獻.' }, bad: { fx: { rapport: -2 }, msg: '有人說你根本是來曬太陽的.' } },
    ],
  },
  {
    id: 'pr-bullpen', cat: 'practice', title: '牛棚練投',
    text: '捕手 {mate} 蹲好了, 說: "來, 丟你最快的."',
    when: (s) => s.p.role !== 'F',
    choices: [
      { label: '全力催球速', odds: 0.35, good: { fx: { pts: 2, ab: { vel: 2 } }, msg: '測速槍跳出你的生涯新高!' }, bad: { fx: { injury: { name: '手肘痠痛', weeks: 3 } }, msg: '手肘一陣刺痛, 只好收工.' } },
      { label: '練變化球', odds: 0.6, good: { fx: { pts: 2, ab: { brk: 1 } }, msg: '曲球的角度越來越漂亮.' }, bad: { fx: {}, msg: '變化球一直掛在好球帶正中間.' } },
      { label: '專心練控球', odds: 0.8, good: { fx: { pts: 2, ab: { ctl: 1 } }, msg: '十球有八球進捕手手套.' }, bad: { fx: {}, msg: '今天就是控不住.' } },
    ],
  },
  {
    id: 'pr-talk', cat: 'practice', title: '練球前的精神喊話', weight: 1.5,
    text: '大家懶洋洋地在拉筋, 氣氛有點低迷.',
    choices: [
      { label: '站出來精神喊話', odds: talkOdds, good: { fx: { rapport: 10, mood: 5 }, msg: '大家被你點燃, 今天練得特別認真!' }, bad: { fx: { rapport: -8 }, msg: '有人小聲說: "自己打擊率先顧好吧."' } },
      { label: '講幹話當氣氛隊友', odds: funOdds, good: { fx: { rapport: 8, mood: 4 }, msg: '全場笑翻, 低迷一掃而空.' }, bad: { fx: { rapport: -4 }, msg: '冷場了. 只有烏鴉飛過.' } },
      { label: '默默拉筋', good: { fx: {}, msg: '安靜地做好自己的事.' } },
    ],
  },
  {
    id: 'pr-rookie', cat: 'practice', title: '新人入隊',
    text: '一個剛退伍的新人來練球, 說他高中打過甲組.',
    choices: [
      { label: '主動教他隊上的規矩', odds: 0.8, good: { fx: { rapport: 6 }, msg: '他叫你學長, 你覺得很受用.' }, bad: { fx: { rapport: -2 }, msg: '他好像覺得你很囉嗦.' } },
      { label: '暗自較勁, 多練一點', odds: 0.6, good: { fx: { pts: 3 }, msg: '有競爭才有進步.' }, bad: { fx: { mood: -5 }, msg: '他真的比你強很多...' } },
    ],
  },

  // ========== 比賽 (週日) ==========
  {
    id: 'gm-clutch', cat: 'game', title: '關鍵打席',
    text: '七局下, 兩出局滿壘, 落後一分. 輪到你.',
    when: (s) => s.p.role !== 'P',
    choices: [
      { label: '第一球就大棒一揮', odds: (s) => 0.25 + s.p.form * 0.3, good: { fx: { mood: 15, rapport: 10, ab: { pow: 1 } }, msg: '再見安打! 全隊衝出休息區把你淹沒!' }, bad: { fx: { mood: -10 }, msg: '內野高飛球, 比賽結束.' } },
      { label: '耐心等好球', odds: (s) => 0.35 + (s.p.ab.eye - 40) / 100, good: { fx: { mood: 8, rapport: 5, ab: { eye: 1 } }, msg: '選到保送, 擠回同分!' }, bad: { fx: { mood: -6 }, msg: '站著被三振, 主審手舉超高.' } },
      { label: '偷點短打', odds: 0.4, good: { fx: { mood: 10, rapport: 6 }, msg: '對手完全沒料到, 三壘跑者回來了!' }, bad: { fx: { mood: -8, rapport: -3 }, msg: '點成投手前小飛球, 隊友表情複雜.' } },
    ],
  },
  {
    id: 'gm-relief', cat: 'game', title: '緊急登板',
    text: '先發投手 {mate} 爆了, 總教練看向你.',
    when: (s) => s.p.role !== 'F',
    choices: [
      { label: '全力投, 把三振拿回來', odds: (s) => 0.25 + s.p.form * 0.3, good: { fx: { mood: 12, rapport: 8, ab: { vel: 1 } }, msg: '連續三上三下, 你是今天的英雄!' }, bad: { fx: { mood: -8, injury: { name: '肩膀發炎', weeks: 2 } }, msg: '被打爆, 肩膀還開始痛.' } },
      { label: '穩穩投, 讓隊友守', odds: 0.55, good: { fx: { mood: 6, rapport: 5 }, msg: '靠著守備撐過危機.' }, bad: { fx: { mood: -5 }, msg: '連續保送, 只好換下場.' } },
    ],
  },
  {
    id: 'gm-ump', cat: 'game', title: '主審的好球帶',
    text: '今天主審的好球帶大概有一張雙人床那麼大.',
    choices: [
      { label: '上前理論', odds: 0.3, good: { fx: { rapport: 6 }, msg: '主審居然收斂了, 隊友都說你很帥.' }, bad: { fx: { missGame: 1, rapport: 2 }, msg: '被驅逐出場, 下一場還被禁賽.' } },
      { label: '算了, 早點出棒', good: { fx: { ab: { con: 1, eye: -1 } }, msg: '你學會了 "兩好球之前就揮".' } },
    ],
  },
  {
    id: 'gm-postgame', cat: 'game', title: '賽後檢討', weight: 1.5,
    text: '今天輸得很難看, 大家在休息區收裝備, 沒人說話.',
    choices: [
      { label: '精神喊話: 下週打回來!', odds: talkOdds, good: { fx: { rapport: 10 }, msg: '大家互相擊掌, 約好下週一起加練.' }, bad: { fx: { rapport: -8 }, msg: '"你今天也沒打好啊." 場面更僵了.' } },
      { label: '當氣氛隊友: 揪吃宵夜', odds: funOdds, good: { fx: { rapport: 8, mood: 5 }, msg: '一盤鹽酥雞, 煩惱都忘了.' }, bad: { fx: { rapport: -3, aff: -3 }, msg: '沒人要去, 回家還被問怎麼那麼晚.' } },
      { label: '默默回家', good: { fx: { aff: 3 }, msg: '早點回家陪家人.' } },
    ],
  },
  {
    id: 'gm-hbp', cat: 'game', title: '觸身球',
    text: '對手投手一顆快速球直接砸在你的手肘上.',
    when: (s) => s.p.role !== 'P',
    choices: [
      { label: '瞪他一眼, 慢慢走上一壘', odds: 0.7, good: { fx: { rapport: 5 }, msg: '你的氣勢讓全隊士氣大振.' }, bad: { fx: { injury: { name: '手肘挫傷', weeks: 2 } }, msg: '走到一壘才發現手肘腫起來了.' } },
      { label: '衝上投手丘', odds: 0.2, good: { fx: { rapport: 8, missGame: 1 }, msg: '兩隊衝出來, 最後大家握手言和. 你被禁賽一場.' }, bad: { fx: { rapport: -10, missGame: 3 }, msg: '聯盟重罰禁賽三場, 隊長很生氣.' } },
    ],
  },

  // ========== LINE 群 (上班時間) ==========
  {
    id: 'ln-chat', cat: 'line', title: '上班時間的群組',
    text: '下午三點, 群組裡 {mate} 開始討論昨天的 MLB 季後賽.',
    choices: [
      { label: '加入聊天', odds: 0.8, good: { fx: { rapport: 4, career: -2 }, msg: '聊到忘記開會.' }, bad: { fx: { career: -6 }, msg: '被主管看到你在滑手機.' } },
      { label: '講個冷笑話', odds: funOdds, good: { fx: { rapport: 7, mood: 3 }, msg: '群組一排 "笑死".' }, bad: { fx: { rapport: -3 }, msg: '已讀 12, 沒人回.' } },
      { label: '跟 {mate} 吵誰才是史上最強', odds: 0.35, good: { fx: { rapport: 6, mood: 4 }, msg: '吵到最後大家都同意你的論點.' }, bad: { fx: { rapport: -10 }, msg: '吵到有人退群...' } },
    ],
  },
  {
    id: 'ln-gear', cat: 'line', title: '群組裡的新裝備', weight: 2,
    text: '{mate} 貼了一張新款手套的圖: "這個配色也太帥了吧, 要不要一起團購?"',
    choices: [
      { label: '回 "買!"', good: { fx: { rapport: 4, mood: 2, promise: 1 }, msg: '大家跟著喊買. (要記得真的去買, 喊了五次以上都沒買會被唾棄)' } },
      { label: '嗆: "不買就是說說哥"', odds: (s) => (s.p.shuoshuo ? 0.05 : s.p.promises > 0 ? 0.3 : 0.75), good: { fx: { rapport: 6 }, msg: '一堆人被你激到, 群組熱鬧滾滾.' }, bad: { fx: { rapport: -8 }, msg: '有人回: "你上次說要買的那支呢?"' } },
      { label: '已讀不回', good: { fx: {}, msg: '錢包保住了.' } },
    ],
  },
  {
    id: 'ln-fight', cat: 'line', title: '群組吵架',
    text: '{mate} 跟另一個隊友為了先發名單在群組吵起來了.',
    choices: [
      { label: '出來打圓場', odds: (s) => 0.4 + (s.p.rapport - 50) / 100, good: { fx: { rapport: 10 }, msg: '兩人和好, 隊長私訊謝謝你.' }, bad: { fx: { rapport: -5 }, msg: '兩邊都覺得你偏袒對方.' } },
      { label: '傳貼圖轉移話題', odds: 0.6, good: { fx: { rapport: 4 }, msg: '一張貓咪貼圖拯救了世界.' }, bad: { fx: {}, msg: '沒人理你的貼圖.' } },
      { label: '默默截圖看戲', good: { fx: { mood: 3 }, msg: '比八點檔還好看.' } },
    ],
  },
  {
    id: 'ln-vote', cat: 'line', title: '群組投票',
    text: '總務發起投票: 今年要不要訂新球衣?',
    choices: [
      { label: '投 "要", 還提議加名字刺繡', odds: 0.7, good: { fx: { rapport: 6, mood: 4 }, msg: '新球衣超帥, 大家都很滿意.' }, bad: { fx: { rapport: -2 }, msg: '刺繡被說太浮誇.' } },
      { label: '投 "不要", 錢要留給手套', good: { fx: { rapport: -2 }, msg: '少數服從多數, 你還是得穿新球衣.' } },
    ],
  },

  // ========== 生活 (工作/感情/家庭) ==========
  {
    id: 'lf-ot', cat: 'life', title: '週五晚上的訊息',
    text: '晚上十點, 主管傳來: "明天可以進公司一下嗎?"',
    choices: [
      { label: '已讀不回, 去練球', odds: 0.5, good: { fx: { rapport: 3 }, msg: '主管後來也沒追問.' }, bad: { fx: { career: -12, mood: -5 }, msg: '週一的會議氣氛很微妙.' } },
      { label: '乖乖去加班', good: { fx: { career: 10, missPractice: 1 }, msg: '你在辦公室看群組的練球照片.' } },
    ],
  },
  {
    id: 'lf-quake', cat: 'life', title: '地震!', when: isJob('eng'), weight: 2,
    text: '半夜一陣搖晃. 手機響了: "機台跳掉了, 全部人回廠."',
    choices: [
      { label: '回公司顧機台', good: { fx: { career: 12, missPractice: 2, missGame: 1, mood: -5 }, msg: '連續顧了三天機台, 週末全沒了.' } },
      { label: '假裝沒聽到', odds: 0.3, good: { fx: { mood: 3 }, msg: '別人處理好了, 好險.' }, bad: { fx: { career: -20, mood: -10 }, msg: '被記了一筆, 年終少了一大截.' } },
    ],
  },
  {
    id: 'lf-oncall', cat: 'life', title: '值班表出爐', when: isJob('doc'), weight: 2,
    text: '下個月的值班表出來了, 剛好卡到三個週末.',
    choices: [
      { label: '找學弟換班', odds: 0.5, good: { fx: { rapport: 3 }, msg: '學弟答應了, 代價是請他吃一頓.' }, bad: { fx: { missPractice: 3, missGame: 2 }, msg: '沒人要換, 週末只能待在醫院.' } },
      { label: '認命值班', good: { fx: { career: 10, missPractice: 3, missGame: 1 }, msg: '主任說你很可靠.' } },
    ],
  },
  {
    id: 'lf-tax', cat: 'life', title: '報稅季', when: isJob('cpa'), weight: 2,
    text: '五月報稅季, 客戶的資料像雪片一樣飛來.',
    choices: [
      { label: '全力衝刺', good: { fx: { career: 12, missPractice: 4, missGame: 2 }, msg: '整個五月你消失了, 隊友以為你退隊.' } },
      { label: '週六一定要去練球', odds: 0.5, good: { fx: { mood: 5 }, msg: '靠著熬夜, 兩邊都顧到了.' }, bad: { fx: { career: -10, mood: -8 }, msg: '漏了一份申報, 被客戶罵翻.' } },
    ],
  },
  {
    id: 'lf-exam', cat: 'life', title: '段考週', when: isJob('teacher'), weight: 2,
    text: '段考週要出考卷, 改考卷, 還要陪學生晚自習.',
    choices: [
      { label: '把考卷帶到球場改', odds: 0.6, good: { fx: { rapport: 3 }, msg: '隊友幫你一起改是非題.' }, bad: { fx: { career: -6 }, msg: '考卷被風吹走了兩張.' } },
      { label: '專心學校的事', good: { fx: { career: 8, missPractice: 2 }, msg: '學生考得不錯, 你很欣慰.' } },
    ],
  },
  {
    id: 'lf-client', cat: 'life', title: '大客戶', when: isJob('sales'), weight: 2,
    text: '大客戶說: "週日一起去打高爾夫吧?" 剛好是比賽日.',
    choices: [
      { label: '去打高爾夫', good: { fx: { career: 14, missGame: 1 }, msg: '訂單到手, 但你還是比較喜歡棒球.' } },
      { label: '邀客戶來看你比賽', odds: 0.4, good: { fx: { career: 10, rapport: 4 }, msg: '客戶看得很開心, 還說要贊助球隊飲料!' }, bad: { fx: { career: -8 }, msg: '客戶覺得被冷落了.' } },
    ],
  },
  {
    id: 'lf-shop', cat: 'life', title: '店裡缺人', when: isJob('shop'), weight: 2,
    text: '週末的工讀生突然離職了.',
    choices: [
      { label: '自己顧店', good: { fx: { career: 10, missPractice: 3, missGame: 1 }, msg: '營業額不錯, 但你好想打球.' } },
      { label: '週末店休去打球', odds: 0.5, good: { fx: { mood: 8 }, msg: '老客人都說: "老闆又去打球喔?"' }, bad: { fx: { career: -12 }, msg: '週末的營業額直接腰斬.' } },
    ],
  },
  {
    id: 'lf-advisor', cat: 'life', title: '指導教授', when: isJob('phd'), weight: 2,
    text: '教授說: "週六早上 meeting, 進度報告一下."',
    choices: [
      { label: '乖乖去 meeting', good: { fx: { career: 10, missPractice: 2 }, msg: '教授很滿意, 畢業有望.' } },
      { label: '說要去 "做田野調查"', odds: 0.4, good: { fx: { mood: 6 }, msg: '教授信了. 球場確實是田野.' }, bad: { fx: { career: -15, mood: -6 }, msg: '教授在臉書看到你的比賽照片.' } },
    ],
  },
  {
    id: 'lf-army', cat: 'life', title: '教召令', when: (s) => s.p.age <= 36, weight: 0.6,
    text: '信箱裡躺著一張教育召集令.',
    choices: [
      { label: '乖乖報到', good: { fx: { missPractice: 1, missGame: 1, ab: { sta: 1 } }, msg: '在營區跑了好幾天的五千公尺.' } },
    ],
  },
  {
    id: 'lf-date', cat: 'life', title: '週末有約', when: hasPartner, weight: 2,
    text: '{gf} 說這個週末想去看展覽, 剛好撞到比賽.',
    choices: [
      { label: '陪 {gf} 去看展', good: { fx: { aff: 12, missGame: 1, mood: 3 }, msg: '展覽其實滿好看的.' } },
      { label: '約下週, 先去比賽', odds: (s) => s.p.partner.aff / 120, good: { fx: { aff: -3 }, msg: '{gf} 說: "好啦, 要打出全壘打喔."' }, bad: { fx: { aff: -15, mood: -8 }, msg: '"下週" 這兩個字你已經說了第三次...' } },
      { label: '帶 {gf} 一起來看比賽', odds: 0.5, good: { fx: { aff: 8, rapport: 5 }, msg: '{gf} 在場邊幫大家加油, 全隊士氣大增!' }, bad: { fx: { aff: -8 }, msg: '{gf} 在場邊曬了三小時, 回家路上一句話都沒說.' } },
    ],
  },
  {
    id: 'lf-anniv', cat: 'life', title: '紀念日', when: hasPartner, weight: 1.5,
    text: '你突然想起來, 今天好像是紀念日.',
    choices: [
      { label: '下班衝去訂餐廳', odds: 0.7, good: { fx: { aff: 10, mood: 4 }, msg: '{gf} 很驚喜, 完全沒發現你差點忘記.' }, bad: { fx: { aff: -6 }, msg: '餐廳全滿, 只訂到火鍋店.' } },
      { label: '裝作沒事, 晚點再補', odds: 0.2, good: { fx: {}, msg: '{gf} 好像也忘了. 好險.' }, bad: { fx: { aff: -20, mood: -10 }, msg: '{gf} 沒忘. 你今晚睡沙發.' } },
    ],
  },
  {
    id: 'lf-chores', cat: 'life', title: '家事分配', when: married, weight: 3,
    text: '{gf} 在冰箱貼了一張家事分配表, 你的欄位寫得滿滿的.',
    choices: [
      { label: '全部包辦 (洗碗掃地拖地洗衣服晾衣服刷馬桶洗廁所倒垃圾)', good: { fx: { aff: 15, mood: -4, missPractice: 1 }, msg: '家裡一塵不染, {gf} 給你一個大大的擁抱.' } },
      { label: '只認領洗碗跟倒垃圾', odds: 0.6, good: { fx: { aff: 3 }, msg: '{gf} 勉強接受.' }, bad: { fx: { aff: -8 }, msg: '"你練球就很有空喔?"' } },
      { label: '說週末要練球, 下週再做', odds: 0.2, good: { fx: {}, msg: '{gf} 嘆了口氣, 自己做了.' }, bad: { fx: { aff: -18, mood: -6 }, msg: '家事分配表被改成全部都是你的名字.' } },
    ],
  },
  {
    id: 'lf-baby', cat: 'life', title: '寶寶的夜晚', when: babyUnder1, weight: 4,
    text: '寶寶半夜三點又哭了, 明天早上要練球.',
    choices: [
      { label: '起來換尿布, 讓 {gf} 睡', good: { fx: { aff: 10, mood: -5, missPractice: 1 }, msg: '你抱著寶寶在客廳走到天亮.' } },
      { label: '假裝睡著', odds: 0.15, good: { fx: {}, msg: '寶寶自己睡著了. 奇蹟.' }, bad: { fx: { aff: -15 }, msg: '{gf} 用腳把你踢下床.' } },
    ],
  },
  {
    id: 'lf-promo', cat: 'life', title: '升遷機會',
    text: '主管暗示, 如果這半年表現好, 年底有機會升遷.',
    choices: [
      { label: '拚了, 週末也接案子', good: { fx: { career: 18, missPractice: 4, missGame: 1 }, msg: '升遷有望, 但你錯過了好幾次練球.' } },
      { label: '平日拚就好', odds: 0.5, good: { fx: { career: 10 }, msg: '主管對你的效率很滿意.' }, bad: { fx: { career: 2 }, msg: '升遷名單上沒有你.' } },
    ],
  },
  {
    id: 'lf-cold', cat: 'life', title: '流感',
    text: '辦公室流感大爆發, 你也中了.',
    choices: [
      { label: '好好休息', good: { fx: { missPractice: 2, mood: -3 }, msg: '在家躺了兩週, 看 MLB 精華安慰自己.' } },
      { label: '吃藥硬撐去練球', odds: 0.4, good: { fx: { rapport: 3 }, msg: '流了一身汗, 居然好了.' }, bad: { fx: { missPractice: 4, rapport: -5 }, msg: '病情加重, 還傳染給半個球隊.' } },
    ],
  },
];
