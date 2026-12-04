# Cursed Delivery 開發指引

- 在此目錄執行 npm 指令。使用 Node.js 22 或 24 及 npm workspaces。
- `npm run dev` 啟動 Vite 和 TS 伺服器。提交前執行 `npm run typecheck`、`npm test`、`npm run test:e2e`。
- `packages/shared/src` 定義通訊契約、輸入驗證與卡牌／包裹資料。伺服器遊戲邏輯放在 `domain/game.ts`，房間生命週期在 `application/rooms.ts`，Socket.IO 訂閱和廣播在 `infrastructure/realtime.ts`。
- 每個回合只有一次成功主要行動。自然倒數只發生於整輪結算，轉寄保留倒數。結算依序執行自然包裹效果、淘汰、每三輪事件、淘汰、勝負判定、包裹補充。
- 使用合法目標集合驗證操作，在同步操作內檢查 turnId、stateVersion 和 actionId。遊戲伺服器產生亂數並管理截止時間。單元測試注入 seed 與時鐘。
- 公開玩家物件只包含手牌數。手牌只送往目前具有效 session 的 socket。避免記錄 session token、公開原始 Member 物件或把未驗證的 Socket.IO 輸入送到遊戲引擎。
- 手機介面與鍵盤操作要保留。動畫遵循 prefers-reduced-motion，音效等到使用者互動才啟動。
