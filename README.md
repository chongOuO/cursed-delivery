# 詛咒快遞 · Cursed Delivery

2–8 人的即時瀏覽器卡牌派對遊戲。快遞員抽牌、轉寄和交換詛咒包裹，在物流事件與倒數中爭取活到最後。介面預設繁體中文，玩家使用暱稱、房間代碼或邀請連結加入。

## 本機啟動

安裝 Node.js 22 或 24，進入本專案根目錄。

```bash
npm ci
npm run dev
```

開啟 Vite 顯示的網址（預設 `http://localhost:5173`）。Vite 將遊戲連線代理至 `3000` 埠。同源正式模式可用以下指令重現。

```bash
npm run build
npm start
```

正式模式預設 `http://localhost:3000`，由 Express 提供 React 靜態資產、Socket.IO 和 `GET /health`。可用環境變數 `PORT` 覆寫。若使用 `.env`，可透過 Node 的 `--env-file` 選項載入，範例見 `.env.example`。

## 多人測試

1. 在第一個瀏覽器工作階段建立房間，複製邀請連結。
2. 用另一個瀏覽器、無痕視窗或獨立瀏覽器 profile 開啟連結，輸入不同暱稱後加入。區網測試時使用主機的區網 IP 和 Vite 或正式服務的埠。
3. 全員按「準備」，房主按「開始遊戲」。在同一頁重新整理可恢復座位與手牌。
4. 對局結束後，房主可按「再玩一局」，所有玩家重新準備。

```bash
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

Vitest 測試涵蓋純遊戲引擎和四名 Socket.IO 用戶端。Playwright 啟動正式建置並建立兩個獨立瀏覽器 context。已有 Chromium 時可用 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指定執行檔。

## 架構

- React、TypeScript、Vite、Tailwind CSS、Zustand、Motion 及 Lucide React 構成瀏覽器介面。
- Express 和 Socket.IO 共用 HTTP server。每房的遊戲狀態和計時器在一個 Node.js process 內。輸入經 Zod 驗證後同步更新，重複 actionId、過期 turnId 或 stateVersion 受伺服器管控。
- npm workspaces 的共用模組提供型別、事件與遊戲定義。遊戲引擎可注入亂數與時間，Socket 層只負責認證、序列化與廣播。
- 伺服器為每位玩家發出 256 位元 session token。玩家的手牌和操作集合透過具有效 session 的單一 socket 傳送。暫時斷線照常結算及自動跳過。
- 房主離線 60 秒可轉移房主權限。有在線玩家的大廳會回收保留期限已滿的離線座位。所有人離線滿 10 分鐘會清房，大廳及結果頁閒置 45 分鐘會清房。

## 部署到 Render Free Web Service

1. 把本專案根目錄提交至自己的 Git 儲存庫並推送。確定 `package-lock.json` 和 `render.yaml` 已提交。
2. 在 Render Dashboard 選擇 **New → Blueprint**，連結該 Git 儲存庫與分支，選擇使用儲存庫根目錄的 `render.yaml`，確認建立 Free Web Service。
3. 若手動建立服務，選 **New → Web Service**、Node runtime、Free，Build Command 填 `npm ci --include=dev && npm run build`，Start Command 填 `npm start`，Health Check Path 填 `/health`。可在環境變數填入 `NODE_VERSION=24.11.1`。
4. 部署完成，開啟 Render 提供的 HTTPS 網址。瀏覽器會依同源使用 HTTPS／WSS，可把房間內的邀請網址分享給玩家。
5. 用兩個瀏覽器工作階段建立及加入同一房間，並在 `/health` 確認回傳 `{"ok":true}`。

Render 休眠後的首次請求可能需要等待。休眠、重新部署、程序重啟皆會清除記憶體中的房間。此版本使用單一 instance，所有玩家應連到同一個服務網址。

## 常見問題

**重新整理後回到首頁。** 伺服器重啟、房間逾期或 seat 的 session 失效可能造成這個結果。頁面會顯示原因。

**按不了卡牌。** 卡牌限自己回合使用，且必須有合法目標。膠水和罷工會限制直接轉寄、退貨、改址及交換。卡牌停用時會顯示原因。

**連不上朋友的房間。** 確認雙方使用同一伺服器、房間代碼正確，且遊戲還在大廳。私人 Cloud 預覽僅供環境擁有者開啟。跨裝置邀請使用可共同存取的 Render URL 或區網位址。

**多人同時歸零。** 自然包裹和物流事件各自使用快照結算。若所有人淘汰，結果頁顯示平手。
