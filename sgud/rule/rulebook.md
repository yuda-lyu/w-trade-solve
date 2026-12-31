# 規則帳本

本檔為套件設計與開發階段之規則帳本(藍圖),為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.當前已做到哪些記於`sgud/state/state.md`.過長時依類型拆為`rulebook_<類型>.md`,本檔只留索引.

> 規則編號:本套件於 2.0.39 尚無編號慣例,自「研究用本金與基礎單位」起以 `WS-BU-<兩位數>` 編列(BU = base unit);後續新類型另立前綴:`WS-GL-<兩位數>`(GL = grid & level,條件門檻之格點與交易次數之級距)、`WS-KN-<兩位數>`(KN = key name,鍵名與期別)、`WS-TB-<兩位數>`(TB = time basis,每根 K 線之秒數與時間口徑)、`WS-TP-<兩位數>`(TP = take profit & stop loss,止盈止損候選)、`WS-FL-<兩位數>`(FL = folder level,列舉層數)、`WS-FW-<兩位數>`(FW = file write,策略資料夾之建立與策略檔寫入)、`WS-DT-<兩位數>`(DT = date & time,日期與時間之處理)、`WS-PF-<兩位數>`(PF = performance,求解之效能)、`WS-RD-<兩位數>`(RD = random,可重現之隨機取值)、`WS-RS-<兩位數>`(RS = read state,讀不到不等於沒有)、`WS-RG-<兩位數>`(RG = range,求解之範圍)、`WS-OP-<兩位數>`(OP = option,自訂函數、起訖時間之格式與文件所舉之鍵).路徑為套件根相對路徑;測試以 `npm test`(mocha `--parallel`).

## 索引

| 類 | 規則 | 位置 |
|---|---|---|
| 研究用本金與基礎單位(`estimKeys` 之 `opt.uIni`、`opt.unit`) | WS-BU-01 ~ WS-BU-08 | 本檔 §1 |
| 測試表 | — | 本檔 §2 |
| 條件門檻之格點與交易次數之級距(`estimKeys` 之 `opt.thsCond`、`opt.levelNumTradeBounds`;`calcLevelNumTrade`、`genStrategyFileName` 之級距設定) | WS-GL-01 ~ WS-GL-09 | 本檔 §3 |
| 鍵名與期別(不依賴特定期別;期別標籤依實際時間跨度換算之鍵名;覆寫前比對舊檔之 `keys`;不得含 `tid` 之分隔字串) | WS-KN-01 ~ WS-KN-03 | 本檔 §4 |
| 每根 K 線之秒數與時間口徑(`estimKeys` 之 `opt.intervalSec`、`opt.timeBasis`) | WS-TB-01 ~ WS-TB-05 | 本檔 §5 |
| 止盈止損候選(`estimKeys` 之 `opt.thsTp`、`opt.thsSl` 之檢測;入庫篩選門檻維持無效用預設) | WS-TP-01 ~ WS-TP-02 | 本檔 §6 |
| 列舉層數(呼叫 wsemi 列舉函數須明給層數;`readStrategies`) | WS-FL-01 | 本檔 §8 |
| 策略資料夾之建立、策略檔寫入與讀舊檔(寫入失敗不靜默、暫存檔改名、`fdData` 之 NUL、讀取端略過暫存檔、舊檔讀不出拒寫、策略夾不得為連結、訊息不含輸入值、寫入前重做比較、以存檔前重跑之成績決定入庫、寫出與判斷同源) | WS-FW-01 ~ WS-FW-11 | 本檔 §9 |
| 日期與時間之處理(日期函數取自 wsemi、台北「現在」字串、`solve.timeSolved`、時區時間函數不自留複本、回測套件移除 `ott` 參數) | WS-DT-01 ~ WS-DT-05 | 本檔 §10 |
| 求解之效能(重複之設計變數組不再評估、覆寫前比較之下界、求解時間與日誌摘要只在需要時取、預建之序列提供者 `opt.provideData`、`opt` 每鍵只讀一次) | WS-PF-01 ~ WS-PF-07 | 本檔 §11 |
| 自訂函數、起訖時間之格式與文件所舉之鍵(`opt.funRunStrategyCustom`、`opt.funRunStrategyCustomBeforeSave`、`timeStart`、`timeEnd`、JSDoc 所舉之專屬超參數) | WS-OP-01 ~ WS-OP-03 | `rulebook_estim.md` §15 |
| 可重現之隨機取值(`estimFinder`、`estimComps` 之 `opt.random`:檢測、取值之次序與公式、原樣交給最佳化函數、未給時之路徑不變;候選之指標 key 先排序) | WS-RD-01 ~ WS-RD-05 | 本檔 §12 |
| 求解之範圍(`estimFinder` 之方向、期間、組成,`estimComps` 之三段計數,`estimPicks` 之過濾函數:給了而無效即拒) | WS-RG-01 ~ WS-RG-03 | 本檔 §14 |
| 讀不到不等於沒有(列舉端之狀態與策略檔內容讀不到即 throw;`fsIsFolder`、`statSync` 站點全集;列舉失敗之訊息;`tid` 與舊式檔名原樣切開) | WS-RS-01 ~ WS-RS-05 | 本檔 §13 |

## 分冊索引

2026-12-26 起依類型分冊(只搬移,條號、節號、標題與內容不變).他處所引之「rulebook.md 之某條」依下表找到所在之檔;〈索引〉所寫之「本檔」指拆分前之 `rulebook.md`,所在之檔以本表為準.新增規則時編號續用、寫入所屬分冊,並更新本表.

| 檔 | 內容 | 條號或節 |
|---|---|---|
| `rulebook.md`(本檔) | 總說明、依類之〈索引〉、已知限制、日期與時間之處理(WS-DT) | 〈索引〉、§7 已知限制、§10 日期與時間之處理 |
| `rulebook_estim.md` | 本金與基礎單位(WS-BU)、格點與級距(WS-GL)、鍵名與期別(WS-KN)、每根秒數與時間口徑(WS-TB)、止盈止損候選(WS-TP)、求解之範圍(WS-RG)、自訂函數與起訖時間之格式(WS-OP) | §1 研究用本金與基礎單位、§3 條件門檻之格點與交易次數之級距、§4 鍵名與期別、§5 每根 K 線之秒數與時間口徑、§6 止盈止損候選、§14 求解之範圍、§15 自訂函數、起訖時間之格式與文件所舉之鍵 |
| `rulebook_solve.md` | 求解之效能(WS-PF)、可重現之隨機取值(WS-RD) | §11 求解之效能、§12 可重現之隨機取值 |
| `rulebook_file.md` | 列舉層數(WS-FL)、策略檔寫入與讀舊檔(WS-FW)、讀不到不等於沒有(WS-RS) | §8 列舉層數、§9 策略資料夾之建立、策略檔寫入與讀舊檔、§13 讀不到不等於沒有 |
| `rulebook_test.md` | 測試表 | §2 測試表 |

## 7. 已知限制(Gitea #182 未涵蓋者;列於此供後續)

- **無損之口徑遷移**(提案 §11 第 4 點):基礎單位(WS-BU-08)與時間口徑(WS-TB-04)口徑不同時,現行不比優劣而以本次口徑覆寫,較差之新口徑解可能覆寫較佳之舊口徑解,口徑不一之寫入者會互相整批改寫.可改為「口徑不同時先以本次口徑重放既有檔之策略,同口徑比等效年化,較佳者以本次口徑寫回」(每次口徑不符多一次回測,遷移完成後即不再發生);宜兩種口徑一併處理,本案未做.
- **口徑覆寫之留痕**(提案 §11 第 5 點):警告只在 `useShowLog` 為 `true` 時輸出,回傳值不帶被覆寫之計數,事後無從得知發生過幾次;是否帶出計數或不論 `useShowLog` 皆輸出,待裁定,本案未做.
- 預設格點之解值(`bestSolution.ps[].value`)帶 `rang` 之累加誤差(例 `-9.799999999999999`),入庫之門檻因取 3 位小數而整潔;為保逐位不變未改(提案 §12 第 3 點).
- `intervalSec` 與 K 線之實際間距不符時,本套件與回測套件皆不檢查(提案 §12 第 4 點);檢查之落點宜在回測套件.
- 其餘入庫篩選門檻(`thNumTrade`、`thRWin`、`thREquivalentCumuProfitOrLossFinalNormYear`)無效時採預設、元素不報(WS-TP-02;提案 §12 第 2 點除 `thsTp`／`thsSl` 外).
- 格點之形式(顯式陣列,各 key 共用)、混用級距設定是否硬性阻擋(不阻擋、識別內帶設定):提出方已裁定,照提案.
- **共用 `opt.provideData` 而每次時間窗不同者之快取累積**:`w-data-tdprovide` 依時間窗快取過濾後之序列而不自行釋放,由呼叫端定期呼叫其 `clear()`(README〈求解之效能〉已載;本套件不代為清除,提供者由呼叫端擁有).
- **求解耗時隨 key 數之成長**:屬最佳化方法之本質,不修.2026-12-29 以 5、10、20 個 key、`Np` 1 與 4 量測:使用局部搜尋者(各演算法之預設)「評估次數 × key 數」於 key 數每加倍時約為 3.5～4.5 倍;`LocalSearchMethod: 'None'` 者評估次數大致不變.
- **評估核心低估之策略不入庫**(WS-FW-10):存檔前重跑之前以評估核心之成績略過重跑,核心低於門檻或不高於既有策略而重跑會較佳者不會被重跑;為省去每次皆重跑之代價而刻意保留.

## 10. 日期與時間之處理

需求出處:使用端裁示(日期處理優先用 wsemi 之日期函數,不在各套件自寫曆法運算;時區時間函數只留一份,放在回測套件).上游規格:`dspec`〈自有套件之共用依賴宣告〉二、〈函數歸屬與數值計算來源〉一;專案原則 14(自有套件不留舊寫法)、18(同類函數歸一處).

- **WS-DT-01 日期運算取自 wsemi**:`src/` 不自寫曆法運算(加減日月年、月末、日期有效性、日期區間列舉);需要時用 wsemi 之日期函數.`src/` 不直接 `import dayjs`(含外掛);`package.json` 不宣告 `dayjs`.
  - 盤點:`git grep -n -E "from 'dayjs|new Date|Date\.(now|UTC|parse)|\.format\(|\.add\(|\.subtract\(|\.diff\(|\.startOf|\.endOf|toISOString|getTime\(|getFullYear|getMonth|getDate\(|genClockTZ" -- src`.站點全集(2026-12-06):只有 `src/estimKeys.mjs` 寫檔前之 `res.solve.timeSolved = ott().format(…)`(WS-DT-03,保留;自 WS-PF-04 起由 `genRes` 移至寫檔前).`src/` 無日期之加減、比較、解析與有效性判定(`timeStart`、`timeEnd` 只驗為非空字串後原樣交資料提供端).`git grep -n "dayjs" -- src package.json` 之匯入須無命中.
  - 非 `src/`:`test/`、`g.mjs` 與 README 範例以 `Date.UTC` + 毫秒間隔產生示範 K 線時間(合成數據,非曆法運算),不在此規則.
- **WS-DT-02 台北「現在」字串由回測套件提供**:本套件不再提供 `nowTpeStr`、`nowTpeStrp`;使用端改由 `w-trade-backtest/src/ott.mjs` 取用(同名).`unit-ott` 為對該相依之契約測試(六個主機時區之子行程,結果皆為台北時間).
  - 測試:`unit-ott`.
- **WS-DT-03 `solve.timeSolved` 取自注入之 `ott`**:`estimKeys` 以呼叫端注入之 `ott()` 之 `format('YYYY-MM-DDTHH:mm:ss')` 記求解時間;時區與「現在」由呼叫端之 `ott` 決定(下游可傳其他時區之 `ott`),本套件不另取台北或主機之現在.故不改用 `genClockTZ`.
  - 盤點:`git grep -n "timeSolved" -- src`.
  - 測試:`unit-estimKeys`〈求解時間solve.timeSolved〉.
- **WS-DT-04 時區時間函數不自留複本**:`src/ott.mjs` 已刪;本套件 `src`(JSDoc 範例)、`test`、`toolg`、根目錄腳本與 README 一律引用 `w-trade-backtest/src/ott.mjs`(深層匯入;預設匯出 `ott`,具名 `ott`、`buildOtt`、`nowTpeStr`、`nowTpeStrp`);`package.json` 之下限 `w-trade-backtest` ≥ 1.1.71、`wsemi` ≥ 1.9.99.`ott` 之解讀規則與 dayjs 限制由回測套件定義(其 JSDoc 與 README),本套件不重述.本套件之輸出不隨主機時區:同一輸入、固定「現在」與固定亂數下,`estimKeys` 落地之策略檔於 UTC、Asia/Taipei、America/New_York 逐位相同.
  - 盤點:`git grep -n -E "\./src/ott|\.\./src/ott|'src/ott|/ott\.mjs'" -- . ':!dist' ':!docs' ':!sgud'`;匯入列須全指向 `w-trade-backtest/src/ott.mjs`(README 之 Breaking changes 以文字記舊路徑者除外).
  - 測試:`unit-hostTz`(子行程以 `env.TZ` 指定主機時區並斷言 `getTimezoneOffset()` 已生效)、`unit-ott`.
- **WS-DT-05 回測套件移除 `ott` 參數之函數**:`w-trade-backtest` ≥ 1.1.71 之 `calcOrdersSummary`、`calcOrdersSummarySimple`、`buildStrategyFastSession`(與內部 `calcBtDays`、`calcDayHoldSpan`)不收 `ott`;本套件之呼叫(現只有兩個測試之快評核心呼叫 `buildStrategyFastSession`)與自訂評估核心之範例依新簽章.`runStrategy(ott, …)` 照舊.`estimKeys` 傳給自訂核心者仍為 `{ ott, strategy, funGetSeries }`.
  - 盤點:`git grep -n -E "(calcOrdersSummary|calcOrdersSummarySimple|buildStrategyFastSession|calcBtDays|calcDayHoldSpan)\(ott" -- src test toolg g.mjs README.md`(README 之 Breaking changes 對舊呼叫之描述除外,應無其他命中).
  - 測試:`unit-estimKeysBaseUnit`〈S8〉、`unit-estimKeysTimeBasis`〈WS-TB-05〉(舊呼叫於 1.1.71 拋 `invalid opt: must be an object`).
- **破壞性變更**(2026-12-04,兩次):①`nowTpeStr`、`nowTpeStrp` 於主機時區之空窗改為正確之台北時間(已隨 2.0.73 之 `src` 發布);②刪 `src/ott.mjs`,改由 `w-trade-backtest/src/ott.mjs` 取用:台北標籤(1980 ~ 2099 之秒/毫秒/日字串、毫秒數、`Date`、現在)於任何主機時區之結果 = 舊版於台北主機之結果(對拍 15,304 輸入 × 8 欄、402 瞬時,0 差);舊版於紐約主機之 12 個輸入與 1 個「現在」為改前之主機缺陷;其他輸入(帶偏移、不存在之日期、其他寫法、0000 ~ 0099、台北歷史夏令時間重疊)之行為改為回測套件之定義,見 README〈Breaking changes〉.
