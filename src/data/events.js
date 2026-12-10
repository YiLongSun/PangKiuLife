// 事件卡. 每年會抽: 練球卡 1 張, 比賽卡 1 張, LINE 群卡 1 張, 生活卡 1 張.
//
// 設計原則 (Alan 指定):
//   1. 沒有一定成功的選項: 每個選項都有成功率, 引擎會把成功率限制在 5% ~ 85%.
//   2. 有得有失: 成功的結果也會付出代價 (練太多球 → 家裡不開心, 衝事業 → 少練球...),
//      失敗的結果通常更慘.
//   3. "氣氛" 在球隊用語是負面的: 只會搞笑不會打球的人才叫 "氣氛隊友".
//
// 卡片格式:
//   id: 不能重複, cat: practice | game | line | life
//   title, text: 標題與內容. 可用 {me} 你的名字, {mate} 隨機隊友, {gf} 另一半, {team} 隊名
//   when(s): 出現條件 (可省略), weight: 出現權重 (預設 1)
//   choices: 選項. 每個選項:
//     label: 按鈕文字, odds: 成功率 (0~1 的數字, 或 (s)=>數字)
//     good / bad: { fx: {...}, msg: '結果文字', solo: '單身時的結果文字 (msg 有提到另一半時要寫)' }
//
// fx 可以用的欄位:
//   mood 心情, career 事業, aff 感情, rapport 隊友感情, pts 練球點數
//   ab: { con: 1, ... } 能力, missPractice 錯過練球次數, missGame 錯過比賽場數
//   injury: { name, weeks, chronic }, promise: 1 (在群組回 "買"), vibe: 1 (被當成氣氛隊友)

// 精神喊話: 看你上一季的場上表現 (form 0~1) 和隊友感情. 打不好的人喊話, 沒人想聽.
const talkOdds = (s) => 0.12 + s.p.form * 0.6 + (s.p.rapport - 50) / 250;
// 講幹話搞笑: 比較容易成功, 但會被貼上 "氣氛隊友" 的標籤
const jokeOdds = (s) => 0.4 + s.p.form * 0.2 + (s.p.rapport - 50) / 200;
// 另一半願不願意放你去打球
const gfOk = (s) => (s.p.partner ? 0.1 + s.p.partner.aff / 140 : 0.5);

const isJob = (id) => (s) => s.p.jobId === id;
const hasPartner = (s) => !!s.p.partner;
const married = (s) => !!(s.p.partner && s.p.partner.married);
const babyUnder1 = (s) => !!s.p.partner && s.p.kids.some((y) => s.year - y < 1);
const kidSchool = (s) => !!s.p.partner && s.p.kids.some((y) => s.year - y >= 4 && s.year - y <= 12);

export const EVENTS = [
  // ========== 練球 (週六) ==========
  {
    id: 'pr-batting', cat: 'practice', title: '週六打擊練習',
    text: '今天餵球的是 {mate}, 球速忽快忽慢, 你決定...',
    choices: [
      { label: '練到天黑, 加練 100 球', odds: 0.4, good: { fx: { pts: 4, ab: { con: 1 }, aff: -6 }, msg: '揮棒軌跡越來越順, 但回家晚了兩小時, {gf} 臉很臭.', solo: '揮棒軌跡越來越順, 回家累到直接睡在沙發.' }, bad: { fx: { pts: 1, aff: -6, injury: { name: '手腕扭傷', weeks: 3 } }, msg: '練太兇, 手腕扭到, 還被念不顧家.', solo: '練太兇, 手腕扭到了.' } },
      { label: '照表操課', odds: 0.65, good: { fx: { pts: 2, mood: -2 }, msg: '穩穩地練完一輪, 只是有點無聊.' }, bad: { fx: { mood: -5 }, msg: '今天手感很差, 什麼都打不到.' } },
      { label: '邊打邊聊天', odds: 0.75, good: { fx: { pts: 1, rapport: 4, ab: { con: -1 } }, msg: '跟大家聊得很開心, 但揮棒越來越隨便.' }, bad: { fx: { rapport: -4, mood: -3 }, msg: '被隊長當眾念: "要聊去旁邊聊."' } },
    ],
  },
  {
    id: 'pr-fielding', cat: 'practice', title: '守備特訓',
    text: '隊長說今天要練雙殺, 一人接 50 顆滾地球.',
    when: (s) => s.p.role !== 'P',
    choices: [
      { label: '撲接每一顆球', odds: 0.4, good: { fx: { pts: 3, ab: { fld: 2 }, mood: -3 }, msg: '守備明顯變好, 但全身痠痛三天.' }, bad: { fx: { injury: { name: '肩膀挫傷', weeks: 4 } }, msg: '撲接撞到肩膀, 痛到舉不起來.' } },
      { label: '確實接好就好', odds: 0.65, good: { fx: { pts: 2, ab: { fld: 1 }, rapport: -2 }, msg: '基本動作越來越扎實, 不過有人說你太保守.' }, bad: { fx: { mood: -4, rapport: -3 }, msg: '漏了好幾顆, 被大家笑.' } },
      { label: '在旁邊撿球', odds: 0.75, good: { fx: { pts: 1, rapport: -3 }, msg: '撿球也是一種貢獻... 吧?' }, bad: { fx: { rapport: -6, ab: { fld: -1 } }, msg: '有人說你根本是來曬太陽的.' } },
    ],
  },
  {
    id: 'pr-bullpen', cat: 'practice', title: '牛棚練投',
    text: '捕手 {mate} 蹲好了, 說: "來, 丟你最快的."',
    when: (s) => s.p.role !== 'F',
    choices: [
      { label: '全力催球速', odds: 0.35, good: { fx: { pts: 2, ab: { vel: 2, ctl: -1 } }, msg: '測速槍跳出生涯新高, 只是球開始亂飛.' }, bad: { fx: { injury: { name: '手肘痠痛', weeks: 4 } }, msg: '手肘一陣刺痛, 只好收工.' } },
      { label: '練變化球', odds: 0.55, good: { fx: { pts: 2, ab: { brk: 1 }, mood: -2 }, msg: '曲球的角度越來越漂亮, 手指磨破皮.' }, bad: { fx: { ab: { ctl: -1 }, mood: -3 }, msg: '變化球一直掛在好球帶正中間.' } },
      { label: '專心練控球', odds: 0.7, good: { fx: { pts: 2, ab: { ctl: 1, vel: -1 } }, msg: '十球有八球進捕手手套, 但球速掉了一點.' }, bad: { fx: { mood: -4 }, msg: '今天就是控不住.' } },
    ],
  },
  {
    id: 'pr-talk', cat: 'practice', title: '練球前的低氣壓', weight: 1.5,
    text: '大家懶洋洋地在拉筋, 有人還在滑手機看股票.',
    choices: [
      { label: '站出來精神喊話', odds: talkOdds, good: { fx: { rapport: 10, mood: 4, aff: -3 }, msg: '大家被你點燃, 練到比平常晚一小時才收.' }, bad: { fx: { rapport: -10, mood: -5 }, msg: '有人小聲說: "自己打擊率先顧好吧."' } },
      { label: '講幹話炒熱場子', odds: jokeOdds, good: { fx: { rapport: 6, vibe: 1 }, msg: '全場笑翻. 不過 {mate} 說: "你就是我們的氣氛隊友啦." (不是稱讚)' }, bad: { fx: { rapport: -5, vibe: 1 }, msg: '冷場. "氣氛都被你搞壞了."' } },
      { label: '默默拉筋', odds: 0.8, good: { fx: { pts: 1, rapport: -2 }, msg: '安靜地做好自己的事, 有人覺得你很冷漠.' }, bad: { fx: { injury: { name: '大腿拉傷', weeks: 2 } }, msg: '拉筋拉太猛, 反而拉傷了.' } },
    ],
  },
  {
    id: 'pr-rookie', cat: 'practice', title: '新人入隊',
    text: '一個剛退伍的新人來練球, 說他高中打過甲組, 守位跟你一樣.',
    choices: [
      { label: '主動教他隊上的規矩', odds: 0.7, good: { fx: { rapport: 6, pts: -1 }, msg: '他叫你學長, 但你自己的練習時間被吃掉了.' }, bad: { fx: { rapport: -3, mood: -3 }, msg: '他好像覺得你很囉嗦.' } },
      { label: '暗自較勁, 多練一點', odds: 0.5, good: { fx: { pts: 3, aff: -4 }, msg: '有競爭才有進步. 只是週末都耗在球場.' }, bad: { fx: { mood: -8, missGame: 1 }, msg: '他真的比你強很多, 這週先發被他拿走了.' } },
    ],
  },
  {
    id: 'pr-heat', cat: 'practice', title: '三十八度的週六',
    text: '氣象局發布高溫警報. 球場的紅土燙到冒煙.',
    choices: [
      { label: '照練不誤', odds: 0.45, good: { fx: { pts: 3, mood: -4 }, msg: '練完整個人曬成黑炭.' }, bad: { fx: { missPractice: 2, mood: -6 }, msg: '中暑了, 在家躺了兩週.' } },
      { label: '找陰影練揮棒', odds: 0.7, good: { fx: { pts: 1, rapport: -2 }, msg: '有練到, 但被說在偷懶.' }, bad: { fx: { rapport: -4 }, msg: '陰影下的位置被 {mate} 搶走了.' } },
      { label: '請假在家吹冷氣', odds: 0.75, good: { fx: { mood: 4, aff: 3, rapport: -4 }, msg: '跟 {gf} 在家看電影, 群組照片裡大家都很慘.', solo: '在家追劇, 群組照片裡大家都很慘.' }, bad: { fx: { rapport: -8 }, msg: '"今天沒來的人下週接 100 顆滾地球."' } },
    ],
  },

  // ========== 比賽 (週日) ==========
  {
    id: 'gm-clutch', cat: 'game', title: '關鍵打席',
    text: '七局下, 兩出局滿壘, 落後一分. 輪到你.',
    when: (s) => s.p.role !== 'P',
    choices: [
      { label: '第一球就大棒一揮', odds: (s) => 0.2 + s.p.form * 0.35, good: { fx: { mood: 15, rapport: 10, ab: { pow: 1 } }, msg: '再見安打! 全隊衝出休息區把你淹沒!' }, bad: { fx: { mood: -10, rapport: -4 }, msg: '內野高飛球, 比賽結束. 休息區一片沉默.' } },
      { label: '耐心等好球', odds: (s) => 0.3 + (s.p.ab.eye - 40) / 100, good: { fx: { mood: 6, rapport: 4, ab: { eye: 1 } }, msg: '選到保送, 擠回同分!' }, bad: { fx: { mood: -8 }, msg: '站著被三振, 主審手舉超高.' } },
      { label: '偷點短打', odds: 0.35, good: { fx: { mood: 8, rapport: 5 }, msg: '對手完全沒料到, 三壘跑者回來了!' }, bad: { fx: { mood: -8, rapport: -5 }, msg: '點成投手前小飛球, 隊友表情複雜.' } },
    ],
  },
  {
    id: 'gm-relief', cat: 'game', title: '緊急登板',
    text: '先發投手 {mate} 爆了, 總教練看向你.',
    when: (s) => s.p.role !== 'F',
    choices: [
      { label: '全力投, 把三振拿回來', odds: (s) => 0.2 + s.p.form * 0.35, good: { fx: { mood: 12, rapport: 8, ab: { vel: 1 } }, msg: '連續三上三下, 你是今天的英雄!' }, bad: { fx: { mood: -8, injury: { name: '肩膀發炎', weeks: 3 } }, msg: '被打爆, 肩膀還開始痛.' } },
      { label: '穩穩投, 讓隊友守', odds: 0.5, good: { fx: { mood: 4, rapport: 4 }, msg: '靠著守備撐過危機.' }, bad: { fx: { mood: -6, rapport: -3 }, msg: '連續保送, 只好換下場.' } },
      { label: '說手臂還沒熱開', odds: 0.6, good: { fx: { rapport: -4 }, msg: '教練換了別人. 你保住了手臂, 失去了信任.' }, bad: { fx: { rapport: -10 }, msg: '"那你來球場幹嘛?" 全隊都聽到了.' } },
    ],
  },
  {
    id: 'gm-ump', cat: 'game', title: '主審的好球帶',
    text: '今天主審的好球帶大概有一張雙人床那麼大.',
    choices: [
      { label: '上前理論', odds: 0.3, good: { fx: { rapport: 6, mood: 3 }, msg: '主審居然收斂了, 隊友都說你很帥.' }, bad: { fx: { missGame: 2, rapport: -3 }, msg: '被驅逐出場, 還被禁賽一場.' } },
      { label: '算了, 早點出棒', odds: 0.6, good: { fx: { ab: { con: 1, eye: -1 } }, msg: '你學會了 "兩好球之前就揮".' }, bad: { fx: { ab: { eye: -1 }, mood: -4 }, msg: '早早出棒, 三個打席都是一球出局.' } },
    ],
  },
  {
    id: 'gm-postgame', cat: 'game', title: '賽後檢討', weight: 1.5,
    text: '今天輸得很難看, 大家在休息區收裝備, 沒人說話.',
    choices: [
      { label: '精神喊話: 下週打回來!', odds: talkOdds, good: { fx: { rapport: 10, aff: -3 }, msg: '大家約好下週提早一小時來加練. 你得跟 {gf} 解釋.', solo: '大家約好下週提早一小時來加練.' }, bad: { fx: { rapport: -10 }, msg: '"你今天也沒打好啊." 場面更僵了.' } },
      { label: '揪吃宵夜搞氣氛', odds: jokeOdds, good: { fx: { rapport: 6, mood: 4, aff: -5, vibe: 1 }, msg: '一盤鹽酥雞, 煩惱都忘了. 回家已經十二點, {gf} 沒睡.', solo: '一盤鹽酥雞, 煩惱都忘了. 回家已經十二點.' }, bad: { fx: { rapport: -3, aff: -6, vibe: 1 }, msg: '沒人要去. "輸球還在搞氣氛喔?" 回家還被問怎麼那麼晚.', solo: '沒人要去. "輸球還在搞氣氛喔?"' } },
      { label: '默默回家', odds: 0.75, good: { fx: { aff: 4, rapport: -4 }, msg: '早點回家陪家人, 群組在檢討的時候你已讀不回.', solo: '早點回家休息, 群組在檢討的時候你已讀不回.' }, bad: { fx: { rapport: -8 }, msg: '有人在群組說: "輸了就跑最快."' } },
    ],
  },
  {
    id: 'gm-hbp', cat: 'game', title: '觸身球',
    text: '對手投手一顆快速球直接砸在你的手肘上.',
    when: (s) => s.p.role !== 'P',
    choices: [
      { label: '瞪他一眼, 慢慢走上一壘', odds: 0.6, good: { fx: { rapport: 5, mood: -2 }, msg: '你的氣勢讓全隊士氣大振, 手肘還是很痛.' }, bad: { fx: { injury: { name: '手肘挫傷', weeks: 3 } }, msg: '走到一壘才發現手肘腫起來了.' } },
      { label: '衝上投手丘', odds: 0.2, good: { fx: { rapport: 8, missGame: 1 }, msg: '兩隊衝出來, 最後大家握手言和. 你被禁賽一場.' }, bad: { fx: { rapport: -10, missGame: 4 }, msg: '聯盟重罰禁賽四場, 隊長很生氣.' } },
    ],
  },
  {
    id: 'gm-family', cat: 'game', title: '家人來看球', when: hasPartner, weight: 1.2,
    text: '{gf} 難得說要來看你比賽.',
    choices: [
      { label: '想要表現, 每球都全力', odds: (s) => 0.2 + s.p.form * 0.4, good: { fx: { aff: 10, mood: 8 }, msg: '剛好打出長打, {gf} 在場邊尖叫!' }, bad: { fx: { aff: -4, mood: -8, injury: { name: '大腿拉傷', weeks: 2 } }, msg: '用力過猛拉傷, {gf} 只看到你一跛一跛下場.' } },
      { label: '平常心打', odds: 0.55, good: { fx: { aff: 5 }, msg: '表現普通, 但 {gf} 覺得你穿球衣很帥.' }, bad: { fx: { aff: -6 }, msg: '{gf} 曬了三小時, 你只上場一個打席.' } },
    ],
  },

  // ========== LINE 群 (上班時間) ==========
  {
    id: 'ln-chat', cat: 'line', title: '上班時間的群組',
    text: '下午三點, 群組裡 {mate} 開始討論昨天的 MLB 季後賽.',
    choices: [
      { label: '加入聊天', odds: 0.7, good: { fx: { rapport: 4, career: -4 }, msg: '聊到忘記開會.' }, bad: { fx: { career: -10 }, msg: '被主管看到你在滑手機.' } },
      { label: '講幹話搞氣氛', odds: jokeOdds, good: { fx: { rapport: 4, career: -2, vibe: 1 }, msg: '群組一排 "笑死". {mate}: "球打不好, 幹話倒是很強."' }, bad: { fx: { rapport: -4, vibe: 1 }, msg: '已讀 12, 沒人回.' } },
      { label: '跟 {mate} 吵誰才是史上最強', odds: 0.35, good: { fx: { rapport: 4, mood: 4, career: -5 }, msg: '吵到最後大家都同意你的論點. 報告也沒寫完.' }, bad: { fx: { rapport: -12, mood: -5 }, msg: '吵到有人退群...' } },
      { label: '關掉通知, 專心上班', odds: 0.8, good: { fx: { career: 5, rapport: -3 }, msg: '工作效率很好, 晚上一看已經 300 則未讀.' }, bad: { fx: { rapport: -6 }, msg: '錯過了群組的重要投票, 被分配去顧器材.' } },
    ],
  },
  {
    id: 'ln-gear', cat: 'line', title: '群組裡的新裝備', weight: 2,
    text: '{mate} 貼了一張新款手套的圖: "這個配色也太帥了吧, 要不要一起團購?"',
    choices: [
      { label: '回 "買!"', odds: 0.85, good: { fx: { rapport: 4, mood: 2, promise: 1 }, msg: '大家跟著喊買. (要記得真的去買, 喊了五次以上都沒買會被唾棄)' }, bad: { fx: { promise: 1, aff: -4 }, msg: '{gf} 剛好看到你的手機: "又要買?"', solo: '喊完才發現這個月預算已經見底.' } },
      { label: '嗆: "不買就是說說哥"', odds: (s) => (s.p.shuoshuo ? 0.05 : s.p.promises + (s.p.promisesOld || 0) > 0 ? 0.25 : 0.7), good: { fx: { rapport: 6, promise: 1 }, msg: '一堆人被你激到. 不過說出口了, 你自己也得買.' }, bad: { fx: { rapport: -10 }, msg: '有人回: "你上次說要買的那支呢?"' } },
      { label: '已讀不回', odds: 0.7, good: { fx: { rapport: -2 }, msg: '錢包保住了, 但大家覺得你很冷.' }, bad: { fx: { rapport: -5 }, msg: '{mate} 標記你: "@{me} 你也要一個吧?" 你還是沒回.' } },
    ],
  },
  {
    id: 'ln-fight', cat: 'line', title: '群組吵架',
    text: '{mate} 跟另一個隊友為了先發名單在群組吵起來了.',
    choices: [
      { label: '出來打圓場', odds: (s) => 0.35 + (s.p.rapport - 50) / 100, good: { fx: { rapport: 10, career: -3 }, msg: '兩人和好, 隊長私訊謝謝你. 你一個下午都在回訊息.' }, bad: { fx: { rapport: -8 }, msg: '兩邊都覺得你偏袒對方.' } },
      { label: '傳貼圖轉移話題', odds: 0.55, good: { fx: { rapport: 3, vibe: 1 }, msg: '一張貓咪貼圖拯救了世界. "又是你在搞氣氛."' }, bad: { fx: { rapport: -4 }, msg: '沒人理你的貼圖, 還有人說: "現在不是搞氣氛的時候."' } },
      { label: '默默截圖看戲', odds: 0.7, good: { fx: { mood: 3, rapport: -2 }, msg: '比八點檔還好看.' }, bad: { fx: { rapport: -10 }, msg: '截圖不小心傳回群組了...' } },
    ],
  },
  {
    id: 'ln-vote', cat: 'line', title: '群組投票',
    text: '總務發起投票: 今年要不要訂新球衣? 一套 2500.',
    choices: [
      { label: '投 "要", 還提議加名字刺繡', odds: 0.65, good: { fx: { rapport: 6, mood: 4, aff: -3 }, msg: '新球衣超帥. {gf}: "你衣櫃還塞得下嗎?"', solo: '新球衣超帥, 但衣櫃快塞不下了.' }, bad: { fx: { rapport: -3, aff: -3 }, msg: '刺繡被說太浮誇, 錢還是照付.' } },
      { label: '投 "不要", 錢要留給手套', odds: 0.5, good: { fx: { rapport: -2 }, msg: '少數服從多數, 你還是得穿新球衣.' }, bad: { fx: { rapport: -6 }, msg: '"就你最小氣." 被截圖流傳.' } },
    ],
  },

  // ========== 生活 (工作/感情/家庭) ==========
  {
    id: 'lf-ot', cat: 'life', title: '週五晚上的訊息',
    text: '晚上十點, 主管傳來: "明天可以進公司一下嗎?"',
    choices: [
      { label: '已讀不回, 去練球', odds: 0.45, good: { fx: { rapport: 3, career: -4 }, msg: '主管後來也沒追問, 但考績多了一個問號.' }, bad: { fx: { career: -14, mood: -6 }, msg: '週一的會議氣氛很微妙.' } },
      { label: '乖乖去加班', odds: 0.8, good: { fx: { career: 10, missPractice: 2, mood: -4 }, msg: '你在辦公室看群組的練球照片.' }, bad: { fx: { career: 3, missPractice: 3, mood: -6 }, msg: '"一下" 變成整個週末.' } },
    ],
  },
  {
    id: 'lf-quake', cat: 'life', title: '地震!', when: isJob('eng'), weight: 2,
    text: '半夜一陣搖晃. 手機響了: "機台跳掉了, 全部人回廠."',
    choices: [
      { label: '回公司顧機台', odds: 0.8, good: { fx: { career: 12, missPractice: 2, missGame: 1, mood: -5, aff: -4 }, msg: '連續顧了三天機台, 週末全沒了.' }, bad: { fx: { career: 4, missPractice: 4, missGame: 2, mood: -8 }, msg: '機台修了一週才好, 你也跟著住在廠裡.' } },
      { label: '假裝沒聽到', odds: 0.3, good: { fx: { mood: 3, career: -4 }, msg: '別人處理好了, 主管有記住你沒來.' }, bad: { fx: { career: -20, mood: -10 }, msg: '被記了一筆, 年終少了一大截.' } },
    ],
  },
  {
    id: 'lf-oncall', cat: 'life', title: '值班表出爐', when: isJob('doc'), weight: 2,
    text: '下個月的值班表出來了, 剛好卡到三個週末.',
    choices: [
      { label: '找學弟換班', odds: 0.5, good: { fx: { rapport: 3, career: -3 }, msg: '學弟答應了, 代價是幫他顧兩個平日夜班.' }, bad: { fx: { missPractice: 3, missGame: 2, mood: -5 }, msg: '沒人要換, 週末只能待在醫院.' } },
      { label: '認命值班', odds: 0.8, good: { fx: { career: 10, missPractice: 3, missGame: 1 }, msg: '主任說你很可靠.' }, bad: { fx: { career: 4, missPractice: 4, missGame: 2, mood: -6 }, msg: '連續 36 小時沒睡, 下一週也爬不起來.' } },
    ],
  },
  {
    id: 'lf-tax', cat: 'life', title: '報稅季', when: isJob('cpa'), weight: 2,
    text: '五月報稅季, 客戶的資料像雪片一樣飛來.',
    choices: [
      { label: '全力衝刺', odds: 0.8, good: { fx: { career: 12, missPractice: 4, missGame: 2 }, msg: '整個五月你消失了, 隊友以為你退隊.' }, bad: { fx: { career: 5, missPractice: 5, missGame: 2, mood: -6 }, msg: '衝刺完還是被客戶抱怨.' } },
      { label: '週六一定要去練球', odds: 0.45, good: { fx: { mood: 5, career: -4 }, msg: '靠著熬夜, 兩邊勉強顧到.' }, bad: { fx: { career: -12, mood: -8 }, msg: '漏了一份申報, 被客戶罵翻.' } },
    ],
  },
  {
    id: 'lf-exam', cat: 'life', title: '段考週', when: isJob('teacher'), weight: 2,
    text: '段考週要出考卷, 改考卷, 還要陪學生晚自習.',
    choices: [
      { label: '把考卷帶到球場改', odds: 0.55, good: { fx: { rapport: 3, career: -2 }, msg: '隊友幫你一起改是非題, 改錯了兩題.' }, bad: { fx: { career: -8 }, msg: '考卷被風吹走了兩張.' } },
      { label: '專心學校的事', odds: 0.8, good: { fx: { career: 8, missPractice: 2 }, msg: '學生考得不錯, 你很欣慰.' }, bad: { fx: { career: 3, missPractice: 3, mood: -4 }, msg: '家長還是來抱怨考題太難.' } },
    ],
  },
  {
    id: 'lf-client', cat: 'life', title: '大客戶', when: isJob('sales'), weight: 2,
    text: '大客戶說: "週日一起去打高爾夫吧?" 剛好是比賽日.',
    choices: [
      { label: '去打高爾夫', odds: 0.7, good: { fx: { career: 14, missGame: 1 }, msg: '訂單到手, 但你還是比較喜歡棒球.' }, bad: { fx: { career: 2, missGame: 1, mood: -5 }, msg: '打了 18 洞, 訂單還是沒簽.' } },
      { label: '邀客戶來看你比賽', odds: 0.4, good: { fx: { career: 10, rapport: 4 }, msg: '客戶看得很開心, 還說要贊助球隊飲料!' }, bad: { fx: { career: -10 }, msg: '客戶覺得被冷落了.' } },
    ],
  },
  {
    id: 'lf-shop', cat: 'life', title: '店裡缺人', when: isJob('shop'), weight: 2,
    text: '週末的工讀生突然離職了.',
    choices: [
      { label: '自己顧店', odds: 0.8, good: { fx: { career: 10, missPractice: 3, missGame: 1 }, msg: '營業額不錯, 但你好想打球.' }, bad: { fx: { career: 3, missPractice: 4, missGame: 2, mood: -5 }, msg: '顧了一整個月, 生意卻很冷清.' } },
      { label: '週末店休去打球', odds: 0.45, good: { fx: { mood: 8, career: -4 }, msg: '老客人都說: "老闆又去打球喔?"' }, bad: { fx: { career: -14 }, msg: '週末的營業額直接腰斬.' } },
    ],
  },
  {
    id: 'lf-advisor', cat: 'life', title: '指導教授', when: isJob('phd'), weight: 2,
    text: '教授說: "週六早上 meeting, 進度報告一下."',
    choices: [
      { label: '乖乖去 meeting', odds: 0.75, good: { fx: { career: 10, missPractice: 2 }, msg: '教授很滿意, 畢業有望.' }, bad: { fx: { career: 2, missPractice: 3, mood: -6 }, msg: '被教授電了三小時, 還要重做實驗.' } },
      { label: '說要去 "做田野調查"', odds: 0.35, good: { fx: { mood: 6, career: -3 }, msg: '教授信了. 球場確實是田野.' }, bad: { fx: { career: -16, mood: -6 }, msg: '教授在臉書看到你的比賽照片.' } },
    ],
  },
  {
    id: 'lf-army', cat: 'life', title: '教召令', when: (s) => s.p.age <= 36, weight: 0.6,
    text: '信箱裡躺著一張教育召集令.',
    choices: [
      { label: '乖乖報到', odds: 0.7, good: { fx: { missPractice: 1, missGame: 1, ab: { sta: 1 } }, msg: '在營區跑了好幾天的五千公尺.' }, bad: { fx: { missPractice: 2, missGame: 2, injury: { name: '腳踝扭傷', weeks: 2 } }, msg: '五千公尺跑到一半扭到腳.' } },
      { label: '申請延期', odds: 0.3, good: { fx: { mood: 3 }, msg: '延期通過, 明年再說.' }, bad: { fx: { missPractice: 2, missGame: 1, mood: -5, career: -3 }, msg: '延期被駁回, 還多跑了好幾趟公文.' } },
    ],
  },
  {
    id: 'lf-date', cat: 'life', title: '週末有約', when: hasPartner, weight: 2,
    text: '{gf} 說這個週末想去看展覽, 剛好撞到比賽.',
    choices: [
      { label: '陪 {gf} 去看展', odds: 0.75, good: { fx: { aff: 10, missGame: 1, rapport: -3 }, msg: '展覽其實滿好看的. 群組裡有人說你 "又被管".' }, bad: { fx: { aff: 3, missGame: 1, mood: -4 }, msg: '一路上都在偷看比賽直播, {gf} 發現了.' } },
      { label: '約下週, 先去比賽', odds: gfOk, good: { fx: { aff: -5 }, msg: '{gf} 說: "好啦, 要打出全壘打喔." 但語氣有點冷.' }, bad: { fx: { aff: -15, mood: -8 }, msg: '"下週" 這兩個字你已經說了第三次...' } },
      { label: '帶 {gf} 一起來看比賽', odds: 0.45, good: { fx: { aff: 6, rapport: 4 }, msg: '{gf} 在場邊幫大家加油, 全隊士氣大增!' }, bad: { fx: { aff: -10 }, msg: '{gf} 在場邊曬了三小時, 回家路上一句話都沒說.' } },
    ],
  },
  {
    id: 'lf-anniv', cat: 'life', title: '紀念日', when: hasPartner, weight: 1.5,
    text: '你突然想起來, 今天好像是紀念日. 但今天也是練球日.',
    choices: [
      { label: '翹掉練球去訂餐廳', odds: 0.7, good: { fx: { aff: 10, missPractice: 1, rapport: -2 }, msg: '{gf} 很驚喜, 完全沒發現你差點忘記.' }, bad: { fx: { aff: -6, missPractice: 1 }, msg: '餐廳全滿, 只訂到火鍋店.' } },
      { label: '練完球再慶祝', odds: gfOk, good: { fx: { aff: -4 }, msg: '{gf} 勉強接受, 但說你身上都是汗味.' }, bad: { fx: { aff: -18, mood: -8 }, msg: '"棒球是你老婆嗎?" 你今晚睡沙發.' } },
      { label: '裝作沒事, 晚點再補', odds: 0.15, good: { fx: {}, msg: '{gf} 好像也忘了. 好險.' }, bad: { fx: { aff: -22, mood: -10 }, msg: '{gf} 沒忘. 你今晚睡沙發.' } },
    ],
  },
  {
    id: 'lf-chores', cat: 'life', title: '家事分配', when: married, weight: 3,
    text: '{gf} 在冰箱貼了一張家事分配表, 你的欄位寫得滿滿的.',
    choices: [
      { label: '全部包辦 (洗碗掃地拖地洗衣服晾衣服刷馬桶洗廁所倒垃圾)', odds: 0.75, good: { fx: { aff: 14, mood: -5, missPractice: 2 }, msg: '家裡一塵不染, {gf} 給你一個大大的擁抱. 週六早上起不來.' }, bad: { fx: { aff: 4, mood: -8, missPractice: 2 }, msg: '做完還被挑剔馬桶沒刷乾淨.' } },
      { label: '只認領洗碗跟倒垃圾', odds: 0.5, good: { fx: { aff: 2 }, msg: '{gf} 勉強接受.' }, bad: { fx: { aff: -10 }, msg: '"你練球就很有空喔?"' } },
      { label: '說週末要練球, 下週再做', odds: 0.15, good: { fx: { aff: -4 }, msg: '{gf} 嘆了口氣, 自己做了.' }, bad: { fx: { aff: -20, mood: -8 }, msg: '家事分配表被改成全部都是你的名字.' } },
    ],
  },
  {
    id: 'lf-baby', cat: 'life', title: '寶寶的夜晚', when: babyUnder1, weight: 4,
    text: '寶寶半夜三點又哭了, 明天早上要練球.',
    choices: [
      { label: '起來換尿布, 讓 {gf} 睡', odds: 0.75, good: { fx: { aff: 10, mood: -5, missPractice: 1 }, msg: '你抱著寶寶在客廳走到天亮.' }, bad: { fx: { aff: 4, mood: -8, missPractice: 2 }, msg: '寶寶哭了一整晚, 你隔天在球場睡著.' } },
      { label: '假裝睡著', odds: 0.15, good: { fx: { aff: -3 }, msg: '寶寶自己睡著了. 奇蹟. 但 {gf} 知道你醒著.' }, bad: { fx: { aff: -18 }, msg: '{gf} 用腳把你踢下床.' } },
    ],
  },
  {
    id: 'lf-kidday', cat: 'life', title: '小孩的運動會', when: kidSchool, weight: 2,
    text: '小孩學校的運動會, 剛好是聯賽的週日.',
    choices: [
      { label: '去運動會', odds: 0.8, good: { fx: { aff: 8, mood: 6, missGame: 1 }, msg: '你在親子接力拿了第一, 小孩超驕傲.' }, bad: { fx: { aff: 4, missGame: 1, injury: { name: '小腿拉傷', weeks: 2 } }, msg: '親子接力太認真, 小腿拉傷.' } },
      { label: '去比賽, 叫 {gf} 錄影', odds: 0.3, good: { fx: { aff: -6 }, msg: '{gf} 錄了, 但影片裡大家都在問爸爸去哪了.' }, bad: { fx: { aff: -16, mood: -10 }, msg: '小孩說: "爸爸比較愛棒球." 你心碎了.' } },
    ],
  },
  {
    id: 'lf-ultimatum', cat: 'life', title: '最後通牒', when: (s) => !!(s.p.partner && s.p.partner.aff < 40), weight: 3,
    text: '{gf} 很認真地說: "我們需要談談. 你週末到底是屬於誰的?"',
    choices: [
      { label: '答應今年少去練球', odds: 0.7, good: { fx: { aff: 14, missPractice: 8, missGame: 3, rapport: -4 }, msg: '你今年的週末屬於家庭了.' }, bad: { fx: { aff: 4, missPractice: 8, missGame: 3, mood: -6 }, msg: '答應了, 但 {gf} 說 "看你做不做得到".' } },
      { label: '帶 {gf} 去旅行', odds: 0.55, good: { fx: { aff: 12, missPractice: 2, missGame: 2 }, msg: '去了一趟花東, 兩個人好像回到剛認識的時候.' }, bad: { fx: { aff: -6, missPractice: 2, missGame: 2 }, msg: '旅行途中一直在回群組, 吵得更兇.' } },
      { label: '說棒球是你唯一的興趣', odds: 0.1, good: { fx: { aff: 3 }, msg: '{gf} 沉默了很久, 說: "好吧, 我懂."' }, bad: { fx: { aff: -25, mood: -12 }, msg: '{gf} 收拾東西回娘家了.' } },
    ],
  },
  {
    id: 'lf-promo', cat: 'life', title: '升遷機會',
    text: '主管暗示, 如果這半年表現好, 年底有機會升遷.',
    choices: [
      { label: '拚了, 週末也接案子', odds: 0.65, good: { fx: { career: 18, missPractice: 4, missGame: 1, aff: -5 }, msg: '升遷有望, 但你錯過了好幾次練球, 也很少在家.' }, bad: { fx: { career: 6, missPractice: 4, missGame: 1, mood: -8 }, msg: '拚了半年, 升遷的是別人.' } },
      { label: '平日拚就好', odds: 0.45, good: { fx: { career: 10, aff: -3 }, msg: '主管對你的效率很滿意, 每天都很晚回家.' }, bad: { fx: { career: 1, mood: -4 }, msg: '升遷名單上沒有你.' } },
    ],
  },
  {
    id: 'lf-cold', cat: 'life', title: '流感',
    text: '辦公室流感大爆發, 你也中了.',
    choices: [
      { label: '好好休息', odds: 0.8, good: { fx: { missPractice: 2, mood: -3 }, msg: '在家躺了兩週, 看 MLB 精華安慰自己.' }, bad: { fx: { missPractice: 4, missGame: 1, mood: -5 }, msg: '拖了一個月才好.' } },
      { label: '吃藥硬撐去練球', odds: 0.35, good: { fx: { rapport: 3, mood: -2 }, msg: '流了一身汗, 居然好了.' }, bad: { fx: { missPractice: 5, missGame: 2, rapport: -6 }, msg: '病情加重, 還傳染給半個球隊.' } },
    ],
  },
];
