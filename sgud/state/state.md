# 狀態(現況)

本檔記載當前已開發功能之最新狀態:各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本.規則帳本(`sgud/rule/rulebook.md`)為藍圖、本檔為現況,兩者比對即知尚未做到者.只記現況、不寫過程(過程寫入`sgud/exp/experience.md`).過長時依功能類型拆為`state_<類型>.md`,本檔只留索引.

> 本套件於 2.0.39 前無 `sgud/`;本檔自「研究用本金與基礎單位」起編列,既有功能(求解、挑選、讀檔等)之現況尚未逐項編列,待後續補.

## 最近一次驗證

- 2027-01-01(dp2096;相對路徑於呼叫當時定案、`estimPicks` 不採用 `opt.provideData` 之說明;規則帳本 WS-FW-02、WS-PF-06;基準 2.0.101):全套 `npm test` 486 案全綠、0 pending(新增 `unit-pathAtCall` 5 案);改前之 `src` 配新測試 4 案失敗,另 1 案為現況;新舊對拍(`abSolve.mjs`)10 個情境、86 檔 0 處不同,比對器自驗皆過;改動行之機械變異 4 項全數轉紅.
- 2026-12-31(ts1938;寫出與判斷同源、`.json` 只剔除尾端、起訖時間格式先於建夾檢測、覆寫之日誌於寫入成功後才印、自訂函數給了而無效即拒、`keys` 以實際之 `tid` 判定、JSDoc 所舉超參數之鍵名;規則帳本 WS-FW-09、WS-FW-11、WS-RS-05、WS-OP-01 ~ 03、WS-KN-03、WS-RD-05;基準 2.0.100):全套 `npm test` 481 案全綠、0 pending.改前之 `src` 配現行測試 16 案失敗(`WS-RD-05` 兩案於改前為綠:排序本已存在,以移除 `.sort()` 轉紅為證);逐項改回 20 項皆轉紅;有效輸入之新舊對拍 132 組(524 次求解、694 個策略檔)與 `abSolve.mjs` 10 個情境皆 0 處不同,比對器自驗皆過;改動行之機械變異 145 項,140 項轉紅,5 項等價.未以本版跑下游套件之測試.
- 2026-12-29(ts1897;以存檔前重跑之成績決定入庫、挑 key 前排序、`comps` 恰三段、`tid` 原樣切開與 key 不得含分隔字串、`buildBaseUnitNotional` 靜態匯入;規則帳本 WS-FW-10、WS-RD-05、WS-RG-02、WS-RS-05、WS-KN-03、WS-BU-06;基準 2.0.99):全套 `npm test` 460 案全綠、0 pending.改前之 `src` 配現行測試 17 案失敗;逐項改回 18 項皆轉紅;新舊對拍(`abSolve.mjs`)10 個情境中,只有評估核心與重跑成績不同之 `rename-rerun` 有差,為刻意修正;`mutRandom.mjs` 40 項除 S13(等價)外皆轉紅;改動行之機械變異 140 項,136 項轉紅,4 項等價.未以本版跑下游套件之測試.
- 求解之範圍(方向、期間、組成、過濾函數)給了而無效即拒絕(規則帳本 WS-RG-01 ~ 03;基準 2.0.96):全套 `npm test` 445 案全綠、0 pending(新增 8 案;改前之 `src` 配新測試 6 案失敗,另 2 案為對照);使用本套件之 w-trade-strategy 以本版跑求解相關 3 個測試檔 60 案全綠.
- 發布前複驗(晚於 2.0.95;`w-trade-backtest` 下限 ^1.1.90):全套 `npm test` 437 案全綠、0 pending.


- 拒絕訊息不含輸入值(WS-FW-08)、寫入前重做比較(WS-FW-09)、空陣列為未給(WS-TP-01、WS-GL-01、WS-GL-04;基準 2.0.95):全套 `npm test` 437 案全綠、0 pending(新增 `unit-rejectMessage` 7 案、`unit-estimKeys` 1 案);改前之 `src` 配 `unit-rejectMessage` 6 案失敗(另 1 案為對照);逐點改回舊寫法 42 項(36 個訊息站點、4 項寫入前之比較、2 項空陣列)皆轉紅(1 項初次存活〔跨級距時以重跑之值比較〕,補案後轉紅);對 2.0.95 之前後對拍(`test/tools/abSolve.mjs`,10 情境、86 檔、含日誌)0 處不同,比對器自驗 5 項皆過.
- 讀不到不等於沒有(`readStrategies`;連結檢測於策略夾本身或跟隨連結後讀不到時不報為連結、亦不放行,循環連結視為不存在;寫入端四個進入點於建夾之前即以讀不到之訊息拒絕;規則帳本 WS-RS-01 ~ 04、WS-FW-07;基準 2.0.95,wsemi 1.9.127):全套 `npm test` 429 案全綠、0 pending(`unit-readStrategies` 50 案、`unit-estimKeysRefuse` 34 案);改前之 `src` 配新測試 9 案失敗,逐項改回舊寫法 4 項皆轉紅;改動行之機械變異 28 項,存活 3 項皆為等價;有效輸入之前後對拍(10 情境、86 檔)0 處不同.
- 可重現之隨機取值(`estimFinder`、`estimComps` 之 `opt.random`;規則帳本 WS-RD-01 ~ 04;基準 2.0.77):改後全套(`npm test -- --jobs 2`)全綠 400 案、0 pending,連跑 5 次皆同,於另一工作目錄之複本亦 400 全綠(2.0.77 為 379 案);新增 `unit-estimFinderRandom` 21 案;修前紅:2.0.77 之 `src` 連跑新測試檔 20 次,21 案中 15 案紅(11 案 20/20 皆紅;另 4 案因修前之取值依 `Math.random` 而 17 ~ 19/20 紅:選多空、選組成取末個、挑 key 手算、成交量類之取值次序)、6 案綠(回歸守門:`chkFdData` 先於 `chkRandom`、`undefined`／`null` 同未給、候選為 0 個之類別、各類只有一個候選不取值、未給時方向經 `Math.random`〔含只取 1 次〕);其中載入失敗類 1 案(缺 `_random.mjs` 之具名匯出而 `TypeError`)、其餘為斷言失敗;單點變異 40 項(`test/tools/mutRandom.mjs`),39 項皆殺、1 項等價(S13:lodash `sample` 與 `randIntOf` 同式同取值次數,1,000,000 次對拍差異 0)(送審前 32 項時 S4、S5、S11、S12 存活,外審後再補 8 案至 21 案,並增 S15 ~ S22 共 8 項皆殺);前後對拍(`test/tools/abSolve.mjs`,`finder` 以外之 9 情境,含未給 `opt.random` 之 `estimFinder` 連 3 次)對 2.0.77 之 `src` 0 處不同、`Math.random` 之耗用次數相同,比對器自驗 5 項皆正確;eslint 改動與新增之 9 檔 0(`src`、`test` 全樹另有既有之 19 個,在未改之 7 檔);前後對拍之工具另以未給分支之植入變異驗其涵蓋(多取一次 `Math.random`、挑 key 改經 `randIntsNdpOf(Math.random, …)` 皆判不同);另植「未給時挑 key 之後多取一次 `Math.random`」於對拍:差異 27、`Math.random` 耗用 1572 → 1557,判不同(單元之外之第二道);下游策略庫套件之決定性夾具(各類只留 1 個 key、指定 `mode` 與 `comps`、給 `oml.random`)依設計不取值而產出不變(提出端以其全套驗證,本輪未跑他套件);未發布、未提交,`version` 未動.
- 2026-12-06(求解之效能,Gitea #311:同一次呼叫內重複參數組之記憶、覆寫前比較以已知值為下界、`solve.timeSolved` 只於寫檔時取、日誌摘要只於 `useShowLog` 時組、預建之序列提供者 `opt.provideData`、`opt` 各鍵只讀一次、下界只記實際寫出之值;規則帳本 WS-PF-01 ~ 07;基準 2.0.76):改後全套 `npm test -- --jobs 2` 全綠 379 案、0 pending,於 `npm pack` 解開之目錄亦 379 全綠(新增 `unit-estimKeysPerf` 31 案;`unit-estimKeys`〈inject〉之期望改為「核心評估次數 = 相異策略數」),`unit-estimKeysPerf` 單獨連跑 10 次皆過;修前紅:2.0.76 之 `src` 跑 `unit-estimKeysPerf` 與 `unit-estimKeys` 19 紅 62 綠(紅者為效能各案、〈inject〉與 `opt` 讀取次數 2 案;下界之各案於 2.0.76 本即綠,為「與逐次讀檔相同」之回歸釘住,其中「寫出之摘要不含該欄」一案於本套件修正前紅);前後對拍(`test/tools/abSolve.mjs`,9 情境含 `useShowLog:false` 之真實最佳化、65 檔,固定亂數)對 2.0.76 之 `src` 0 處不同,給 `opt.provideData` 與不給者 0 處不同,比對器自驗 5 項(多檔、少檔、改數字、改日誌判不同,只改時刻欄判相同)與植入記憶回傳值誤差之負對照皆正確;同一對拍之合成情境:`ott()` 呼叫(RGA 預設)36,748 → 1,447 次、策略檔讀取 17,198 → 17 次、自訂評估核心呼叫(加速核心)3,744 → 946 次,寫檔次數皆不變;單點變異 25 項,殺 23、等價 2(另提出端 39 項),下界取寫出內容之變異 8 項皆殺;eslint 只有既有之 1 個 `no-template-curly-in-string`;`npm pack`(`dist` 於複本建置)後乾淨目錄離線安裝,匯出 11 個與 2.0.76 相同、冒煙求解通過;repo 之 `dist` 未重建(發布時產製);未發布、未提交,`version` 未動.
- 2026-12-04(刪 `src/ott.mjs` 改引用 `w-trade-backtest/src/ott.mjs`、配合回測套件移除 `ott` 參數,規則帳本 WS-DT-01 ~ 05;`package.json` 之 `w-trade-backtest` `^1.1.71`、`wsemi` `^1.9.99`):改前全套 341 案全綠;升版未改碼 343 過 2 紅(即快評呼叫之舊簽章);改後全套 `npm test` 全綠 348 案、0 pending(新增 `unit-hostTz` 7 案);修前紅:`unit-hostTz` 於改前鏡像之紐約主機 3 案;單點變異 6 項皆擊殺;改前改後之輸出對拍(固定亂數與時鐘,17 段求解流程、68 個輸出檔)於台北、UTC、紐約主機 0 處不同,「現在」落於紐約空窗時只有 `timeTest`、`timeSolved` 不同(改前之缺陷);`dist` 以 `toolg/gDistRollup.mjs` 重建,`npm pack` 於乾淨目錄安裝後匯出正常、包內無 `src/ott.mjs`;未發布、未提交,`version` 未動.
- 2026-12-04(日期處理改用 wsemi,規則帳本 WS-DT-01 ~ 03;`package.json` 之 `wsemi` 為 `^1.9.97`):改前全套 334 案全綠;改後全套 `npm test` 全綠 341 案、0 pending(新增 `unit-ott` 6 案、`unit-estimKeys` 1 案);修前紅:`unit-ott` 於 4 個有空窗之主機時區各 1 案失敗;單點變異 12 項皆擊殺(另改前之 `ott.mjs` 跑現行測試紅 4 案);`dist` 以 `toolg/gDistRollup.mjs` 重建,`npm pack` 於乾淨目錄安裝後匯出與外部 `require` 清單同前;未發布、未提交,`version` 未動.
- 2026-11-30(策略資料夾之建立、策略檔寫入與讀舊檔失敗不靜默、舊檔口徑無法解讀拒寫、策略夾不得為連結,規則帳本 WS-FW-01 ~ 07;`package.json` 之 `wsemi` 為 `^1.9.88`):全套 `npm test` 全綠 334 案、0 pending(既有 286 案 + `unit-estimKeysWriteFail` 22 案 + `unit-estimKeysRefuse` 26 案);與前一發布版(`wsemi` 1.9.87)之新舊對拍(固定亂數與時鐘,以 `opt.random` 給最佳化亂數,策略檔 63 個、輸出樹 87 項含日誌)正常路徑 0 處不同;單點變異 46 項皆擊殺;本輪改動之 `src/` 與測試工具檔 eslint 0(`test/unit-estimKeys.test.mjs` 有 1 個既有 `no-template-curly-in-string`);`jsdoc` 無 ERROR.未發布、未提交,`version` 未動.
- 2026-11-26(wsemi 1.9.80 列舉函數第 2 參數遷移,`package.json` 之 `wsemi` 為 `^1.9.80`;規則帳本 WS-FL-01):`src/readStrategies.mjs:85` 改為 `{ levelLimit: 1 }`(第 1 層,行為不變);既有〈僅列第1層, 子資料夾與其內檔案皆不列入〉即層數測試,變異 4 項皆擊殺(見經驗檔);全套 `npm test` 全綠 286 案、0 pending(案數與前一次相同,本輪未新增測試);ESLint 於 `src/readStrategies.mjs` 為 0 error,`test/unit-readStrategies.test.mjs` 有 4 個既有 `quotes` 錯誤(第 228、239、256、264 行,與 `HEAD` 相同,本輪未動);未發布、未提交,`package.json` 之 `version` 未動.
- 版本基準:2.0.43(`package.json` 版號未動,發布由使用者之流程處理;`w-trade-backtest` 下限現為 `^1.1.44`,已 ≥ 1.1.43).
- 2026-11-20(跟跑 wsemi 1.9.70 之訊息改字,`package.json` 之 `wsemi` 為 `^1.9.70`):`randomIntsNdpRange` 範圍錯誤訊息改為 `invalid vstart: must be <= vend`(不帶輸入值),`unit-estimComps` 之「向已清空之類別挑選」案之期望依此改字;產品行為不變(空類別仍拋錯);`src/` 與 `test/` 無其他比對 wsemi 訊息之處;全套 `npm test` 全綠 286 案、0 pending.
- 2026-11-19(條件門檻之格點、交易次數之級距、每根 K 線之秒數與時間口徑、止盈止損候選之檢測、覆寫前比對 `keys`、`unit` 取自回測套件之回傳):全套 `npm test` 全綠 286 案、0 pending(既有 232 案 + `unit-estimKeysGridLevel` 26 案 + `unit-estimKeysTimeBasis` 13 案 + `unit-estimKeysGuard` 14 案 + `unit-estimKeysBaseUnit`〈U1〉1 案);未給新選項之前後對拍(固定亂數與時鐘;確定性函數表 + 求解流程 11 段、策略檔 43 個)與 2.0.43 逐位相同,止盈止損候選給數字字串者只有 `solve.thsTp`／`solve.thsSl` 之記錄由字串變數值(見經驗檔);`node g.mjs` 輸出與 README 相符.
- 2026-11-18(研究用本金與基礎單位,基準 2.0.39):全套全綠 232 案;與 2.0.39 之對拍 0 處不同.

## 日期與時間之處理

| 項 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| `src/` 無自寫曆法運算、不直接匯入 `dayjs`,`package.json` 不宣告 | 已做 | WS-DT-01 | 盤點指令(帳本) |
| `nowTpeStr`、`nowTpeStrp` 改由 `w-trade-backtest/src/ott.mjs` 提供 | 已做 | WS-DT-02 | `unit-ott`(相依契約) |
| `solve.timeSolved` 取自注入之 `ott()` | 已做(程式未改,測試固化) | WS-DT-03 | `unit-estimKeys`〈求解時間solve.timeSolved〉 |
| 刪 `src/ott.mjs`,引用改 `w-trade-backtest/src/ott.mjs`;`estimKeys` 之輸出於 UTC、台北、紐約主機逐位相同 | 已做 | WS-DT-04 | `unit-hostTz`、`unit-ott`、盤點指令 |
| 呼叫回測套件已移除 `ott` 參數之函數者依新簽章(`buildStrategyFastSession`,僅測試) | 已做 | WS-DT-05 | `unit-estimKeysBaseUnit`〈S8〉、`unit-estimKeysTimeBasis`〈WS-TB-05〉 |

已知缺口與待辦:

- `docs/` 仍含舊 `ott.mjs.html`(由使用者之發布腳本重建 `jsdoc` 時清除,本輪不重建).
- 經 `ott` 之其他限制(dayjs 衍生運算、台北歷史夏令時間)由回測套件定義,本套件不另處理.

## 策略資料夾之建立、策略檔寫入與讀舊檔

| 項 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| `fdData` 含 NUL 於各進入點拒收 | 已做 | WS-FW-01 | `unit-estimKeysWriteFail`〈WS-FW-01〉 |
| 建夾失敗即 reject(固定訊息與 code);並行建立照常 | 已做 | WS-FW-02 | 〈WS-FW-02〉 |
| `fdData`、`fdOhlc`、`fdParam` 之相對路徑於呼叫當時定案 | 已做(晚於 2.0.101) | WS-FW-02 | `unit-pathAtCall` |
| 寫策略檔失敗即 reject、既有檔不變、不留暫存檔;改名重試 10 次 | 已做 | WS-FW-03 | 〈WS-FW-03〉 |
| 暫存檔改名寫出,內容同原格式 | 已做 | WS-FW-04 | 〈WS-FW-04、WS-FW-05〉 |
| `readStrategies` 略過暫存檔 | 已做 | WS-FW-05 | 同上 |
| 舊策略檔讀不出可比較之內容(含口徑 `settings`／`unit`／`timeBasis`／`intervalSec` 無法解讀)時拒寫(`code` 系統碼／`E_PARSE`／`E_READ`) | 已做 | WS-FW-06、WS-BU-08、WS-TB-04 | `unit-estimKeysRefuse`〈WS-FW-06〉 |
| 四個進入點之位置參數、`numTrade`、雜湊碰撞之訊息為固定文字,不含輸入值 | 已做 | WS-FW-08 | `unit-rejectMessage`〈WS-FW-08〉 |
| 寫入前於同一段同步程式內重讀同名檔並重做優劣比較(存檔前重跑期間他寫入者寫入之較佳策略不被覆寫) | 已做 | WS-FW-09 | `unit-rejectMessage`〈WS-FW-09〉 |
| 覆寫之日誌(較差、基礎單位口徑、時間口徑)於寫入成功後才印 | 已做 | WS-FW-09 | `unit-estimKeysWriteFail`〈WS-FW-03〉 |
| 存檔前重跑者以重跑之成績重算三門檻並比較優劣,未達或不較佳者不寫;評估核心之成績只用來略過重跑 | 已做 | WS-FW-10 | `unit-estimKeysPerf`〈WS-FW-10〉 |
| 摘要先轉為寫出後讀回之內容,衍生欄位、檔名、三門檻、優劣比較、寫出與下界皆由它而來(有無存檔前重跑皆同);無法序列化者先於比較即拒 | 已做 | WS-FW-11 | `unit-estimKeysPerf`〈WS-FW-11〉 |
| 策略夾為指向資料夾之連結時寫入端與讀取端皆拒;跟隨連結後或本身之狀態讀不到者 throw `failed to read the strategy folder`(系統錯誤碼在 `code`),先於載入數據、讀取任何選項與建立資料夾(既有之檔案、尚不存在者之狀態讀不到時亦同) | 已做 | WS-FW-07 | 〈WS-FW-07〉 |
| `readStrategies` 之策略夾狀態、列舉或須讀之策略檔內容讀不到時 throw `failed to read the strategy folder`(系統有提供錯誤碼時在 `code`),不回空陣列、不少列;不存在(含循環連結)、檔案、非 json 者照舊;無效之 `fd` 不論型別皆印出並回空陣列 | 已做 | WS-RS-01、02、04 | `unit-readStrategies`〈WS-RS-01、WS-RS-02、WS-RS-04〉 |
| `readStrategies` 以分隔字串原樣切開 `tid` 與舊式檔名(不去空白、不略過空段);主檔名只剔除尾端之 `.json` | 已做 | WS-RS-05 | `unit-readStrategies`〈WS-RS-05〉 |

已知缺口與待辦:

- `readStrategies`:狀態讀不到之子資料夾會被列為檔案(WS-RS-03).
- 評估核心低估之策略不入庫:核心未達門檻或不高於既有策略者不重跑(WS-FW-10,刻意);無存檔前重跑者亦同,記憶體內之值未達門檻者不序列化亦不寫(WS-FW-11,刻意).
- 晚於 2.0.99 之前以存檔前重跑寫入之策略檔可能未達其 `solve` 所記之門檻,或較被其覆寫者差;不回頭清理,由使用端以檔內 `summary` 核對.
- 列舉策略資料夾之他套件(非經 `readStrategies` 者)須自行略過 `*.tmp`(只在寫入中或行程被終止後出現).
- 拒寫即中止整輪求解:既有策略庫若有損毀檔(例如舊版就地覆寫時中斷所留),算到該 `tkid` 之求解會 reject,須人工移除或修復;訊息不帶檔名(固定訊息).
- 舊檔之身分欄(`tkid`／`name`／`interval`／`keys`)缺漏或型別不合者照舊不比對(WS-KN-02).
- 目標策略檔為符號連結者拒收寫入(需寫入時 reject `invalid fdData: must allow writing strategy files`,不取代連結、不經之寫入;讀舊檔照舊跟隨連結;wsemi 1.9.91 起之行為);本機無權建立檔案符號連結,以替身 `lstatSync` 實跑與讀碼確認,未以真實檔案符號連結實測,亦無行為測試.
- 策略夾於進入點與建夾檢測之後才換成連結者不再複核.
- 持檔與掛載點型連結之測試僅 Windows 執行;Linux 未實跑.

## 研究用本金與基礎單位(`estimKeys` 之 `opt.uIni`、`opt.unit`)

| 項 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| `opt.uIni`(數字或數字字串,轉為數值後落地;預設 1000) | 已做 | WS-BU-01 | `unit-estimKeysBaseUnit` S1／S4／S5／K4／S7 |
| `opt.unit` 之檢測、轉型與落地(`settings.unit`;每策略一份副本;落地者取自 `buildBaseUnitNotional` 回傳之 `unit`) | 已做 | WS-BU-02 | 同上 + S2／S8／U1 |
| 單一策略不設持倉門檻;適應函數與入庫門檻不含本金絕對值 | 已做(程式未改,測試固化) | WS-BU-03、04 | S3 |
| 檔名不變 | 已做(程式未改,測試固化) | WS-BU-05 | S6 |
| 靜態匯入 `buildBaseUnitNotional`(不留舊版容忍分支) | 已做 | WS-BU-06 | S9(Node ≥ 20.6 或 18.19) |
| 日誌(給 `unit` 時顯示最大持倉名義) | 已做 | WS-BU-07 | L1 |
| 新舊口徑混存(同 tkid 覆寫前比對 `settings.unit`) | 已做 | WS-BU-08 | M1 |

已知缺口與待辦:

- S9 以解析鉤子在子行程模擬回測套件缺檔;`package.json` 未宣告 `engines`,Node 較舊者略過該案.
- 日誌之「最大持倉名義」只取摘要可得之 `uTradeAllMax`;每單名義之範圍不在摘要內,未顯示.
- 混存警告只在 `useShowLog` 為 `true` 時輸出.

## 條件門檻之格點與交易次數之級距(`opt.thsCond`、`opt.levelNumTradeBounds`)

| 項 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| `opt.thsCond` 之檢測與轉換(數字或數字字串;嚴格遞增;至多 1,001 點) | 已做 | WS-GL-01 | `unit-estimKeysGridLevel`〈WS-GL-01 ~ 03〉 |
| 格點之編碼(`[...格點+vdir, ...格點−vdir]`;vdir = max(max\|格點\|, 2) × 5)與查表還原(格點原值;解值非可用值拋 `invalid x`) | 已做 | WS-GL-02 | 同上(含替身最佳化函數之子行程案) |
| `solve.thsCond`(給予時才記;不入 `tkid` 與檔名) | 已做 | WS-GL-03 | 同上 |
| 級距設定之檢測與轉換(`estimKeys`、`calcLevelNumTrade`、`genStrategyFileName` 共用;後兩者為設定物件 `opt.levelNumTradeBounds`;至多 101 個;`calcLevelNumTrade` 之回呼寫法照舊可用) | 已做 | WS-GL-04 | `unit-estimKeysGridLevel`〈WS-GL-04 ~ 08〉〈WS-GL-09〉 |
| 級距代碼 = 不大於交易次數之最大下界 | 已做 | WS-GL-05 | 同上 |
| `tkid`／檔名帶級距設定(`@下界`) | 已做 | WS-GL-06 | 同上 |
| 混用不同級距設定時互不覆寫 | 已做 | WS-GL-07 | 同上(混用案) |
| `solve.levelNumTradeBounds`(給予時才記) | 已做 | WS-GL-08 | 同上 |
| 未給時逐位不變 | 已做 | WS-GL-09 | 〈WS-GL-09〉+ 與 2.0.43 之對拍 |
| 不依賴特定期別;期別標籤依實際時間跨度換算之鍵名無碰撞 | 已做(程式未改,測試固化) | WS-KN-01 | 〈WS-KN-01〉 |
| 覆寫前比對舊檔之 `keys`(不同即 `hash collision`;舊檔無 `keys` 不比對) | 已做 | WS-KN-02 | `unit-estimKeysGuard`〈WS-KN-02〉 |
| `estimKeys` 拒收含 `tid` 分隔字串之 key(含剔除 `name`、`interval` 與縮寫後才出現者) | 已做 | WS-KN-03 | `unit-rejectMessage`〈WS-KN-03〉 |

已知缺口與待辦:

- 混用不同級距設定只做到「互不覆寫、可分辨」,不拒絕混用(拒絕須資料夾標記或列舉全庫).
- 下游重算檔名者(例如策略庫重算工具)須傳入策略檔之 `solve.levelNumTradeBounds`,否則得預設級距之檔名.
- 格點只有「各 key 共用之顯式陣列」一種形式;「範圍 + 步長」與依 key／因子類別分別給未做.
- 預設格點之解值帶 `rang` 之累加誤差(入庫之門檻因取 3 位小數而整潔),為保逐位不變未改.

## 每根 K 線之秒數與時間口徑(`opt.intervalSec`、`opt.timeBasis`)

| 項 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| 給予時以回測套件之 `parseBarTime`(靜態匯入;下限 ≥ 1.1.43,不留舊版分支)檢測;以契約測試核對其實際回傳 | 已做 | WS-TB-01 | `unit-estimKeysTimeBasis`〈WS-TB-01 契約〉 |
| 只附加有給之鍵(接於既有鍵與 `unit` 之後;值為 `parseBarTime` 之回傳) | 已做 | WS-TB-02 | 〈WS-TB-02、03〉 |
| 只給 `intervalSec`／`'open'` 時績效數字同未給;`'span'` 依回測套件計算 | 已做(計算在回測套件) | WS-TB-03 | 同上 |
| 同 `tkid` 覆寫前之口徑 = 基礎單位 + 時間口徑(缺 `timeBasis` ≡ `'open'`;`'open'` 不計 `intervalSec`) | 已做 | WS-TB-04 | 〈WS-TB-04〉 |
| 自訂評估核心收到兩鍵 | 已做 | WS-TB-05 | 〈WS-TB-05〉 |

已知缺口與待辦:

- 時間口徑之警告只在 `useShowLog` 為 `true` 時輸出;回傳值不帶被覆寫之計數(待裁定).
- 口徑不同時不比優劣即覆寫(無損遷移〔以本次口徑重放舊策略再比〕未做,宜與基礎單位之同形規則一併處理);同一資料夾須單一口徑之前提只寫在文件.
- `intervalSec` 與 K 線實際間距不符時不檢查(回測套件亦不檢查).

## 止盈止損候選(`opt.thsTp`、`opt.thsSl`)

| 項 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| 未給、`null`、空陣列採預設;給了而無效即 throw(非陣列、元素非有效數字、0、負數、除以 100 取至小數 3 位後為 0),先於建夾與載入數據;數字字串轉為數值落地 | 已做 | WS-TP-01 | `unit-estimKeysGuard`〈WS-TP-01〉 |
| 入庫篩選門檻(`thNumTrade`、`thRWin`、`thREquivalentCumuProfitOrLossFinalNormYear`)維持無效用預設 | 已做(程式未改,測試固化) | WS-TP-02 | 〈WS-TP-02〉 |

已知缺口與待辦:

- 只檢「取捨後為正」,無上界(回測套件對 `settings.rTakeProfit`／`rStopLoss` 亦只要求正數).
- 下游(如策略庫套件)傳入之候選若含無效元素,改版後會於選項解析時即拋,而不再於求解途中或靜默求解.

## 求解之效能(`estimKeys` 之重複評估、覆寫前比較、`opt.provideData`)

| 項 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| 同一次呼叫內記憶相異之設計變數組(鍵為全數字陣列之字串串接,`-0` 另記) | 已做 | WS-PF-01 | `unit-estimKeysPerf`〈s1、s2、s9、s10〉 |
| 重複之組:未達門檻或不優於已知值者直接回傳記下之核心適應值,其餘照常完整評估;`ifun` 照常遞增 | 已做 | WS-PF-02 | 〈s1 ~ s8e〉、`unit-estimKeys`〈inject〉 |
| 覆寫前比較以本次呼叫已知之值為下界(讀過或寫過者,寫過者取自寫出後讀回之摘要;皆為指派),不高於下界即不重讀策略檔 | 已做 | WS-PF-03 | 〈s3、s3b、s4 ~ s8j〉 |
| `solve.timeSolved` 只於寫檔前取 `ott()` | 已做 | WS-PF-04 | 〈WS-PF-04〉 |
| 日誌摘要只於 `useShowLog` 為真值時組 | 已做 | WS-PF-05 | 〈WS-PF-05〉 |
| `opt.provideData`:預建之序列提供者;每次呼叫以其 `buildGetTimeSeriesByTimeRange` 取本次時間窗之查詢函數;無效即拋固定訊息(不含輸入值);給予時不檢起訖時間之格式 | 已做 | WS-PF-06、WS-OP-02 | 〈WS-PF-06〉、`unit-estimKeysGuard`〈WS-OP-02〉 |
| `opt` 各鍵一次呼叫內只讀一次,傳給最佳化函數者鍵同 `{ ...opt }` | 已做 | WS-PF-07 | 〈WS-PF-07〉(2 案) |
| 求解結果(策略檔、回傳值、日誌)與 2.0.76 逐位相同(兩個時刻欄除外) | 已做 | WS-PF-01 ~ 05 | `test/tools/abSolve.mjs`(不入全套) |

已知缺口與待辦:

- 下界只反映本次呼叫所知;他行程同時寫入「較差」之值、刪檔或寫壞檔時,本次呼叫不重讀而行為與改前不同(見規則帳本 WS-PF-03 之已知差異);同一資料夾由多個行程只寫較佳值者不受影響.
- 寫入後之下界,其值取自寫出內容,而「身分與口徑同本次」仍為推定:自訂評估核心就地改寫傳入之 `strategy`(如 `settings` 之時間口徑)時,2.0.76 會因口徑不同再覆寫,現版依下界判不寫.2026-12-29 裁定不改:README 已載明前提為評估核心不改寫傳入之 `strategy`.
- 「官方回測之重跑延後」(找到較佳者後再以官方回測重算)未做,另案評估.
- `estimFinder`／`estimPicks` 讀自用之鍵後把同一 `opt` 轉傳下層,整條呼叫鏈上這些鍵仍被讀兩次(各函數內一次);未改.
- 下游策略庫套件之 `oml` 保留鍵未含 `provideData`(使用者若自給即生效);由該套件之配合案處理.
- `estimPicks`、`estimComps`、`estimFinder` 給 `opt.provideData` 時,可選之指標 key 仍由 `fdParam` 列出(介面未要求列舉之函數);不報錯,README 與 JSDoc 已載(WS-PF-06).
- 共用 `opt.provideData` 而每次時間窗不同者,其快取由呼叫端以 `clear()` 清除(README 已載);求解耗時隨 key 數約平方成長(使用局部搜尋者;README 與 JSDoc 已載).

## 求解之範圍(方向、期間、組成、過濾函數)

| 項 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| `estimFinder` 之 `opt.mode`、`opt.timeStart`、`opt.timeEnd`、`opt.comps` 給了而無效即拒 | 已做 | WS-RG-01 | `unit-estimFinder` |
| `comps` 恰三段(空段亦計)、各為 0 以上之安全整數;大於該類 key 數者取全部 | 已做 | WS-RG-02 | `unit-estimComps`〈WS-RG-02〉 |
| 三個過濾函數給了而非函數即拒 | 已做 | WS-RG-03 | `unit-estimPicks`〈WS-RG-03〉 |
| 自訂評估核心與存檔前重跑函數給了而非函數即拒,先於建夾與載入數據 | 已做 | WS-OP-01 | `unit-estimKeysGuard`〈WS-OP-01〉 |
| 起訖時間格式不合者先於建夾與載入數據即拒(收拒與訊息同 `w-data-tdprovide`) | 已做 | WS-OP-02 | `unit-estimKeysGuard`〈WS-OP-02〉 |
| JSDoc 所舉各演算法之專屬超參數皆為其所宣告之鍵 | 已做 | WS-OP-03 | `unit-estimKeysGuard`〈WS-OP-03〉 |

已知缺口與待辦:

- 位置參數 `ott` 非函數者不檢測,於回測或寫檔時才拋 `TypeError`(WS-OP-01 之盤點);未改.
- `estimPicks` 之 `funPickKeys` 非函數時之訊息為 `funPickKeys is not a function`,不含輸入值而格式與其他位置參數(`invalid <名稱>: must be …`)不同;未改.

## 可重現之隨機取值(`estimFinder`、`estimComps` 之 `opt.random`)

| 項 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| 檢測:各入口讀一次;`undefined`／`null` 為未給;非函數即拋固定訊息(不含輸入值),先於取值、建夾與載入數據 | 已做 | WS-RD-01 | `unit-estimFinderRandom`〈WS-RD-01〉4 案 |
| 給了時方向、組成、挑 key 依序只經它(`randIntOf`、`randIntsNdpOf` 之公式同 `w-optimization`,只有一個候選時不取值),其後原樣交給最佳化函數 | 已做 | WS-RD-02 | 〈WS-RD-02〉13 案 |
| 未給時程式路徑與取值之次序不變 | 已做 | WS-RD-03 | 〈WS-RD-03〉3 案、`test/tools/abSolve.mjs`(不入全套) |
| 同一輸入與同一序列之策略檔、回傳值、日誌逐位相同(`solve.timeSolved`、`summary.timeTest` 除外) | 已做 | WS-RD-04 | 〈WS-RD-04〉 |
| 候選之指標 key 依字碼單元排序,同一序列之結果與檔案系統之列舉順序無關 | 已做 | WS-RD-05 | `unit-estimPicks`、`unit-estimFinderRandom`〈WS-RD-05〉 |

已知缺口與待辦:

- 只有一個候選時不取值,與 `w-optimization` 之 `randInt`(一律取值)差一處;已裁定(2026-12-06)照此(改為一律取值則下游之決定性夾具之產出改變),差異寫於 `src/_random.mjs` 檔頭與 JSDoc、規則帳本 WS-RD-02.
- 不重複抽樣自寫於 `src/_random.mjs`;wsemi 1.9.129 已提供收產生函數之版本,但只剩一個候選之步仍取值,改用會改變給了 `random` 者之取值序列,2026-12-29 裁定保留自寫(回饋 #38).
- 寫策略檔之暫存檔名仍耗用 `Math.random`(wsemi 之原子寫入),不影響結果;以攔截 `Math.random` 重現者之序列於首次寫檔後錯開(README 已載).
- `opt.random` 為繼承或不可列舉之屬性時,選多空、選組成與挑 key 用它而最佳化函數收不到(`estimKeys` 之 `rest()` 只轉傳自有可列舉之鍵,`opt` 其餘各鍵同);已記為已知限制(不修),見規則帳本 WS-RD-01、JSDoc 與 README.
