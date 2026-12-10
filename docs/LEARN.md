# 開發與部署教學

這份文件寫給第一次做網頁 + GitHub Pages 的人. 照著做大約 20 分鐘.

## 1. 這個網站是怎麼運作的?

- **純靜態網站**: 只有 HTML, CSS, JavaScript 三種檔案, 沒有後端伺服器, 也沒有資料庫. 所以可以免費放在 GitHub Pages.
- **存檔**: 存在瀏覽器的 `localStorage`, 每個人的進度只在自己的手機/電腦上.
- **ES modules**: `index.html` 用 `<script type="module">` 載入 `src/main.js`, 各檔案之間用 `import` / `export` 互相引用. 不需要 webpack, vite 之類的打包工具.
- **邏輯和畫面分開**: `src/engine/` 只負責算 "發生了什麼事", 完全不碰網頁. `src/main.js` 負責把結果畫出來. 好處是遊戲邏輯可以直接用 Node 測試.
- **種子化亂數**: 遊戲裡所有隨機都來自 `src/core/rng.js`, 給同一個種子就會得到同一串亂數. 這讓 bug 可以重現, 也能讓隊友挑戰同一段人生.

## 2. 在自己電腦上跑起來

1. 安裝 [Node.js](https://nodejs.org/) (LTS 版本).
2. 在專案資料夾開終端機 (VS Code: `Ctrl + ~`).
3. 執行:
   ```bash
   npm test       # 跑測試, 看到 pass 就代表遊戲邏輯正常
   npm run dev    # 開本機伺服器
   ```
4. 打開瀏覽器到 `http://localhost:8080`.
5. 改了檔案後, 重新整理網頁就會看到結果 (如果沒更新, 按 `Ctrl + Shift + R` 強制重新整理).

## 3. 改成你們球隊的內容

打開 `src/data/team.js`, 把範例的隊友, 對手換掉. 注意:

- 文字要用單引號 `'...'` 包起來, 每一項後面要有逗號.
- 文字裡可以用 `{mate}` (隨機隊友), `{me}` (玩家名字), `{team}` (隊名), `{gf}` (另一半).
- 改完先跑 `npm test`, 確定沒打錯字把遊戲弄壞.

想加新事件? 在 `src/data/events.js` 複製一個現有的事件, 改 `id` (不能重複), 標題, 內容和選項就好.

## 4. 放上 GitHub 並自動部署

### 4-1. 建立 repo

1. 到 GitHub 右上角 `+` → **New repository**.
2. Repository name 例如 `pangkiulife`. 選 **Public** (免費帳號的 GitHub Pages 需要公開 repo).
3. 不要勾 "Add a README" (我們已經有了), 按 **Create repository**.

### 4-2. 上傳程式碼

在專案資料夾執行 (把 `你的帳號` 換掉):

```bash
git init
git add .
git commit -m "第一版: 美樂鷹棒球人生模擬器"
git branch -M main
git remote add origin https://github.com/你的帳號/pangkiulife.git
git push -u origin main
```

不習慣指令的話, 也可以用 [GitHub Desktop](https://desktop.github.com/) 或 VS Code 左邊的 "原始碼控制" 面板, 用按的完成.

### 4-3. 開啟 GitHub Pages

1. 到 repo 的 **Settings** → 左邊 **Pages**.
2. **Source** 選 **GitHub Actions**.
3. 到 **Actions** 分頁, 會看到 "Deploy Pages" 正在跑 (如果沒有, 點進去按 **Run workflow**).
4. 跑完 (綠色勾勾) 之後, 網址是 `https://你的帳號.github.io/pangkiulife/`.

之後每次 `git push`, GitHub 都會自動: 跑測試 → 測試通過 → 部署新版. 測試沒過就不會部署, 不怕把網站弄壞.

### 4-4. (選用) 自訂網域

如果有自己的網域, 在 Settings → Pages → Custom domain 填入, 並到網域商設定 CNAME 紀錄指向 `你的帳號.github.io`.

## 5. 日常修改流程

```bash
# 改檔案...
npm test                       # 確認沒壞
git add .
git commit -m "新增隊友阿凱的遲到梗"
git push                       # 一兩分鐘後網站自動更新
```

## 6. 授權須知

原作 [YaKy⚾Life](https://github.com/LeoGGcat/yakyulife) 是 CC BY-NC 4.0 授權, 我們的改作也沿用同一個授權:

- ✅ 可以給隊友玩, 可以分享, 可以繼續改.
- ✅ 網站頁尾與 README 必須保留原作者 LeoGGcat (最先生) 的標示, 請不要刪掉.
- ❌ 不能拿來賺錢 (例如放廣告, 收費).
