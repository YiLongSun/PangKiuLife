# 乙組棒球人生 PangKiuLife ⚾

**乙組棒球人生模擬器** — 25 歲加入新竹美樂鷹, 征戰新竹右岸棒球聯賽, 週六練球, 週日比賽. 在加班, 約會, 顧小孩, 家事與膝蓋的夾擊下, 你能打出多少 WAR? 引退時比的不只是場上成績, 還有手套數量, 球棒等級, 有沒有老婆, 有沒有小孩, 身上有沒有傷.

這是做給球隊隊友娛樂用的小遊戲, 純靜態網頁, 免費架在 GitHub Pages.

## 原作與授權

> 本專案的遊戲概念, 玩法架構與靈感來自
> **[YaKy⚾Life 棒球人生模擬器](https://github.com/LeoGGcat/yakyulife)**,
> 原作者 **[LeoGGcat](https://github.com/LeoGGcat) (最先生)**, 以 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 授權.
> 感謝原作者! 原作是職業棒球生涯, 本作改寫成業餘乙組球隊的情境, 程式碼重新撰寫.

本專案同樣採用 **[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.zh-hant)** 授權: 可以自由分享, 修改, 但**不得商業使用**, 且必須保留原作者與本作的姓名標示. 詳見 [LICENSE](LICENSE).

## 怎麼玩

節奏和原作一樣: **一年一回合**, 從 25 歲打到最多 45 歲.

1. 年初選今年的出賽定位 (二刀流 / 專心投球 / 專心守備), 和平日晚上要做什麼 (加班, 健身, 打擊場, 陪另一半, 耍廢).
2. 逛運動用品店, 用大家都一樣的每月預算買手套和球棒 (Mizuno, Zett, 久保田, HATAKEYAMA...). 6000 元以上可以貼 LINE 群炫耀.
3. 翻 4 張事件卡: 練球, 比賽, LINE 群, 生活. 精神喊話和氣氛隊友的成功率看你的場上表現.
4. 感情大事: 遇到對象, 28~32 歲求婚, 35 歲前生小孩.
5. 結算 52 次週六練球 (加班, 地震顧機台, 教召, 約會, 顧小孩, 受傷都會缺席), 把練球點數分配到能力上.
6. 打 20 場聯賽 + 7 場隊內賽, 算出投手 WAR, 野手 WAR 與平均 WAR.
7. 尾牙抽獎, 隊內獎項. 在群組喊 "買" 超過 5 次都沒買, 會被唾棄為 "說說哥".
8. 引退後產生人生總分, 一鍵複製貼到球隊群組.

## 客製化成你們的球隊

**只要改 [`src/data/team.js`](src/data/team.js) 就好**, 裡面有:

| 項目 | 說明 |
|---|---|
| `TEAM` | 隊名, 城市, 練球日, 比賽日, 球隊實力 |
| `MONEY` | 入隊費, 年費, 每月棒球預算 |
| `SCHEDULE` | 聯賽場數, 隊內賽場數, 練球次數 |
| `TEAMMATES` | 隊友名單與每個人的梗 |
| `LEAGUE` | 聯盟名稱與對手球隊 |

其他內容:
- 事件卡: [`src/data/events.js`](src/data/events.js)
- 職業, 守位, 出賽定位, 平日晚上: [`src/data/jobs.js`](src/data/jobs.js)
- 裝備品牌與價格: [`src/data/gear.js`](src/data/gear.js)
- 女友名單與家事: [`src/data/partners.js`](src/data/partners.js)

## 專案結構

```
index.html              網頁本體
css/style.css           樣式
src/
  main.js               介面: 畫面渲染, 按鈕事件, 存檔
  core/rng.js           種子化亂數
  engine/               遊戲邏輯 (不碰畫面, 可以用 Node 測試)
    game.js             主流程: 一年的步驟, 事件卡, 感情, 練球, 賽季, 年末
    match.js            單場比賽模擬 (7 局制)
    player.js           球員能力, 升級成本, 老化
    war.js              投手/野手/平均 WAR
    awards.js           隊內獎項, 人生總分, 生涯稱號
  data/                 ★ 遊戲內容 (改這裡最簡單)
    team.js             球隊, 費用, 賽程, 隊友, 聯盟
    events.js           事件卡
    jobs.js             職業, 守位, 出賽定位, 平日晚上
    gear.js             裝備品牌, 價格, 等級
    partners.js         女友名單, 家事
tests/engine.test.mjs   自動測試
.github/workflows/      自動部署到 GitHub Pages
docs/LEARN.md           開發與部署教學
```

和原作相比的取捨: 沒有框架也沒有 build 步驟 (跟原作一樣, 直接打開就能跑); 遊戲邏輯和畫面完全分開, 所以測試只需要 Node 內建的 `node --test`, 不用安裝 Playwright; 所有客製內容集中在 `src/data/`.

## 本機執行

```bash
# 需要 Node.js 18 以上
npm test          # 跑測試
npm run dev       # 開本機伺服器, 打開 http://localhost:8080
```

ES modules 不能直接雙擊 `index.html` 開啟 (瀏覽器會擋), 一定要透過本機伺服器. 也可以用 VS Code 的 Live Server 擴充套件.

## 部署

push 到 `main` 就會自動測試並部署. 第一次設定請看 [docs/LEARN.md](docs/LEARN.md).
