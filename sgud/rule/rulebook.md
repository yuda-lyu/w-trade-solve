# 規則帳本

本檔為套件設計與開發階段之規則帳本(藍圖),為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.當前已做到哪些記於`sgud/state/state.md`.過長時依類型拆為`rulebook_<類型>.md`,本檔只留索引.

> 規則編號:本套件於 2.0.39 尚無編號慣例,自「研究用本金與基礎單位」起以 `WS-BU-<兩位數>` 編列(BU = base unit);後續新類型另立前綴:`WS-GL-<兩位數>`(GL = grid & level,條件門檻之格點與交易次數之級距)、`WS-KN-<兩位數>`(KN = key name,鍵名與期別)、`WS-TB-<兩位數>`(TB = time basis,每根 K 線之秒數與時間口徑)、`WS-TP-<兩位數>`(TP = take profit & stop loss,止盈止損候選)、`WS-FL-<兩位數>`(FL = folder level,列舉層數)、`WS-FW-<兩位數>`(FW = file write,策略資料夾之建立與策略檔寫入)、`WS-DT-<兩位數>`(DT = date & time,日期與時間之處理)、`WS-PF-<兩位數>`(PF = performance,求解之效能)、`WS-RD-<兩位數>`(RD = random,可重現之隨機取值)、`WS-RS-<兩位數>`(RS = read state,讀不到不等於沒有).路徑為套件根相對路徑;測試以 `npm test`(mocha `--parallel`).

## 索引

| 類 | 規則 | 位置 |
|---|---|---|
| 研究用本金與基礎單位(`estimKeys` 之 `opt.uIni`、`opt.unit`) | WS-BU-01 ~ WS-BU-08 | 本檔 §1 |
| 測試表 | — | 本檔 §2 |
| 條件門檻之格點與交易次數之級距(`estimKeys` 之 `opt.thsCond`、`opt.levelNumTradeBounds`;`calcLevelNumTrade`、`genStrategyFileName` 之級距設定) | WS-GL-01 ~ WS-GL-09 | 本檔 §3 |
| 鍵名與期別(不依賴特定期別;期別標籤依實際時間跨度換算之鍵名;覆寫前比對舊檔之 `keys`) | WS-KN-01 ~ WS-KN-02 | 本檔 §4 |
| 每根 K 線之秒數與時間口徑(`estimKeys` 之 `opt.intervalSec`、`opt.timeBasis`) | WS-TB-01 ~ WS-TB-05 | 本檔 §5 |
| 止盈止損候選(`estimKeys` 之 `opt.thsTp`、`opt.thsSl` 之檢測;入庫篩選門檻維持無效用預設) | WS-TP-01 ~ WS-TP-02 | 本檔 §6 |
| 列舉層數(呼叫 wsemi 列舉函數須明給層數;`readStrategies`) | WS-FL-01 | 本檔 §8 |
| 策略資料夾之建立、策略檔寫入與讀舊檔(寫入失敗不靜默、暫存檔改名、`fdData` 之 NUL、讀取端略過暫存檔、舊檔讀不出拒寫、策略夾不得為連結) | WS-FW-01 ~ WS-FW-07 | 本檔 §9 |
| 日期與時間之處理(日期函數取自 wsemi、台北「現在」字串、`solve.timeSolved`、時區時間函數不自留複本、回測套件移除 `ott` 參數) | WS-DT-01 ~ WS-DT-05 | 本檔 §10 |
| 求解之效能(重複之設計變數組不再評估、覆寫前比較之下界、求解時間與日誌摘要只在需要時取、預建之序列提供者 `opt.provideData`、`opt` 每鍵只讀一次) | WS-PF-01 ~ WS-PF-07 | 本檔 §11 |
| 可重現之隨機取值(`estimFinder`、`estimComps` 之 `opt.random`:檢測、取值之次序與公式、原樣交給最佳化函數、未給時之路徑不變) | WS-RD-01 ~ WS-RD-04 | 本檔 §12 |
| 讀不到不等於沒有(列舉端之狀態與策略檔內容讀不到即 throw;`fsIsFolder`、`statSync` 站點全集;列舉失敗之訊息) | WS-RS-01 ~ WS-RS-04 | 本檔 §13 |

## 1. 研究用本金與基礎單位(`opt.uIni`、`opt.unit`)

需求出處:使用端(Gitea #175).上游規格:`dspec` 〈輸入參數之檢測機制〉K4(檢測之值即使用之值)、K7(數字類收數字字串)、V19(訊息格式)、V20(不回顯輸入值).

- **WS-BU-01 `opt.uIni`**:`estimKeys` 之 `opt.uIni` 寫入策略之 `settings.uIni`;未給(`null`／`undefined`)為 1000(既有行為);給予者須為有效正數(以 wsemi `isenum(v, { gt: 0 })` 判定:數字或數字字串,正有限),通過即以 `cdbl` 轉為數值後落地(K4、K7);無效(含 `0`、負數、`NaN`、`Infinity`、`'0x10'`、`''`、布林、陣列、物件、包裝物件、BigInt)即 throw `invalid opt.uIni: must be a positive number`(不帶值,V19／V20),於建立 `fdData` 與載入數據之前.
  - 盤點:`git grep -n "uIni" src/estimKeys.mjs`.站點全集:選項解析 1 處(已套)、`strategy.settings.uIni` 1 處(已套);`src/calcFitness.mjs` 讀 `settings.uIni` 但與本金之絕對值無關(WS-BU-04).
  - 測試:`unit-estimKeysBaseUnit`〈S1〉〈S4〉〈S5〉〈K4〉〈S7〉.
- **WS-BU-02 `opt.unit` 之檢測、轉型與落地**:`opt.unit = { rule, buffer, units }`(介面同 `w-trade-backtest` ≥ 1.1.40 之 `settings.unit`).`null`／`undefined` 視為未給;非一般物件 throw `invalid opt.unit: must be an object`.給予時先 `cloneDeep` 取一次各欄之值(其後檢測與轉換皆用此副本,檢測之值即使用之值),再以 `buildBaseUnitNotional(unit, 'opt.unit')` 檢測(與回測各路徑檢測 `settings.unit` 者同一函數;其訊息以 `invalid opt.unit` 起頭、不帶值;**不另加型別限制**);通過後以其回傳之轉型後選項 `bu.unit`(`rule.stepSize`／`minQty`／`minNotional`、`buffer`、`units` 皆為數值,`buffer`、`units` 為 `null` 或未給者已補 0.1 與 1,不寫入 `null`)覆蓋副本之對應欄位(`Object.assign(unit.rule, bu.unit.rule)`、`unit.buffer`、`unit.units`;**本套件不另自行轉換**);交易規則之其他欄(查得時刻、來源等)與 `unit` 之其他欄原樣保留(只覆蓋該五值,不以回傳物件整個取代);寫入策略之 `settings.unit`(鍵序:既有五鍵 `uIni, uTrade, rTakeProfit, rStopLoss, rFee` 後接 `unit`;**每個策略各一份副本**,為一般物件;不改呼叫端物件).`settings.uTrade` 維持 1(鍵與鍵序不變,給 `unit` 時回測不讀).評估(`runStrategy`、`funRunStrategyCustom`、存檔前重跑)皆以此 `settings`,不另傳參數;自訂評估核心須依 `strategy.settings.unit` 計每單名義.未給時 `settings` 與既有逐位相同.
  - **落地之 `unit` 取自回測套件之回傳**(2026-11-19 起;回測套件 ≥ 1.1.43 之 `buildBaseUnitNotional` 回傳 `unit`):不偏離回測套件之解析、檢測之值即使用之值(K4);結果與先前(本套件以 `cdbl`、`cint` 自行轉換)逐位相同.測試〈U1〉以子行程把 `buildBaseUnitNotional` 換成「檢測同真實、回傳之 `unit` 為另一組值」之替身,斷言落地者為替身之回傳(記錄欄與鍵序不變);〈K4〉以多種寫法斷言轉換前後 `key` 相同、重放相同(續留).未給 `unit` 不因本選項載入該檔之作法(WS-BU-06)不變.
  - 盤點:`git grep -n -E "runStrategy\(|funRunStrategyCustom\(|funRunStrategyCustomBeforeSave\(" src/estimKeys.mjs`.站點全集:評估 4 處(官方 2、自訂 2),皆傳入同一 `strategy` 物件(已套);`genStrategyFileName(..., strategy.settings, ...)` 2 處(檔名不讀 `settings`,WS-BU-05).
  - 測試:`unit-estimKeysBaseUnit`〈S1〉〈K4〉〈S2〉〈S4〉〈S5〉〈S7〉〈S8〉.
- **WS-BU-03 單一策略不設持倉門檻**:最大持倉名義(`summary.uTradeAllMax`;給 `unit` 時為實際名義)是否超過 `uIni` 不檢、不剔除、不中止,只隨摘要落地;入庫條件與適應函數不因 `uIni` 或 `unit` 而變;自訂評估核心之摘要契約(四欄)不變;回傳之鍵不變.持倉組合是否超過本金由挑選端判定.
  - 為何:入庫資格不得隨幣價與標的而異;求解本不以持倉與本金比較.
  - 測試:`unit-estimKeysBaseUnit`〈S3〉.
- **WS-BU-04 適應函數與入庫門檻不含本金之絕對值**:`calcFitness` 之勝率、等效年化與「損益正負」(`uEquityFinal − uIni ≤ 0`)皆與本金大小無關;入庫三門檻(交易次數、勝率、等效年化)亦同(程式未改).
  - 測試:`unit-estimKeysBaseUnit`〈S3〉(同一策略以 `uIni` 1 與 10000 重放之適應值相同);`unit-calcFitness`(既有).
- **WS-BU-05 檔名不變**:`genStrategyFileName` 只依幣種、週期、`tid`(方向與指標組成)與交易次數級距;`settings`(含 `uIni` 與 `unit`)不參與;`unit` 只改每單名義、不改進場與交易次數 ⇒ 同一策略之檔名不變.
  - 測試:`unit-estimKeysBaseUnit`〈S6〉;`unit-genStrategyFileName`(既有).
- **WS-BU-06 動態載入**:`buildBaseUnitNotional` 只在給 `opt.unit`,或覆寫前之舊策略檔含 `settings.unit` 而須解讀時(WS-FW-06)才由 `loadBuildBaseUnitNotional` 動態載入(頂層不匯入),使不用基礎單位者不依賴回測套件之新檔(下游裝到不含該檔之舊版回測套件時,本套件與未用新選項者仍可載入);給 `opt.unit` 而載入失敗或預設匯出非函數 ⇒ throw `opt.unit requires w-trade-backtest >= 1.1.40 (src/buildBaseUnitNotional.mjs)`(載入失敗時尾接 `: <錯誤碼>`,不帶原生錯誤之訊息與路徑,V20),不報成選項無效、不建立 `fdData`;解讀舊檔時之載入失敗同「舊檔無法解讀」(WS-FW-06).
  - 盤點:`git grep -n "buildBaseUnitNotional" src/`,頂層 `import ... buildBaseUnitNotional` 須為 0.
  - 測試:`unit-estimKeysBaseUnit`〈S9〉(子行程以 `test/tools/noBaseUnitHook.mjs` 模擬缺檔或無預設匯出,需 Node ≥ 20.6 或 18.19).
- **WS-BU-07 日誌**:`useShowLog` 之日誌中,未給 `unit` 時「每次下單金額」為 `uTrade`(逐位不變);給 `unit` 時各單名義依基礎單位而異、不讀 `uTrade`,該欄改為「最大持倉名義(基礎單位)」,值為摘要之 `uTradeAllMax`(摘要缺此欄時為空字串);不再印寫死之 1.
  - 測試:`unit-estimKeysBaseUnit`〈L1〉.
- **WS-BU-08 新舊口徑混存**:同 tkid 之覆寫前(`checkSavable`,預查與寫入前之比較同),既有策略檔之 `settings.unit` 與本次不同——一方有一方無,或 `buildBaseUnitNotional(...).key`(轉型後之交易規則三欄、緩衝、單位數)不同(既有者**無法解析**不屬「不同」,依 WS-FW-06 拒寫)——⇒ **不以等效年化比較**,以本次口徑覆寫,並於 `useShowLog` 為 `true` 時記一行警告 `警告: 既有策略與本次之基礎單位口徑不同, 以本次口徑覆寫(不比較等效年化)`(第二引數僅帶檔名,不帶 `unit` 之值);查得時刻與來源等記錄欄不計,數字字串與數字之同值視為相同;口徑相同者照舊以等效年化比較;`uIni` 不屬口徑.
  - 盤點:`git grep -n "checkSavable(" src/estimKeys.mjs`.站點全集:定義 1 處、呼叫 2 處(存檔前重跑之前之預查、寫入前之比較),同一函數故皆已套.
  - 測試:`unit-estimKeysBaseUnit`〈M1〉(含鑑別前提:既有之等效年化高於本次,無本規則時不覆寫).

## 2. 測試表

| 測試檔 | 內容 |
|---|---|
| `unit-estimKeysBaseUnit`(新增) | S1 `settings` 之鍵序、`uIni`、`unit` 之補齊與記錄欄保留、不改呼叫端物件(含深凍結輸入)、`buffer`／`units` 為 `null` 時補預設;K4 數字字串轉為數值(`uIni`、`rule` 三欄、`buffer`、`units`;其重放與原字串重放皆與檔內摘要相同;各種寫法轉換前後 `buildBaseUnitNotional(...).key` 相同;取值器每次讀取不同時落地值為通過檢測者);S2 以檔內 `settings` 重放與檔內摘要相同、去掉 `unit` 重放之交易筆數、已平倉筆數、勝率相同而最大持倉不同(鑑別前提:各單名義相異);S6 檔名與去掉 `unit` 之重放所組者相同、`genStrategyFileName` 不受 `settings` 影響;S3 不設持倉門檻:`uIni` 1(小於任一單之名義)時照常入庫、適應值與 `uIni` 10000 之重放相同,替身核心給超過 `uIni` 之摘要照常入庫、摘要缺 `uTradeAllMax` 亦可、回傳不帶新鍵,`calcFitness` 不受 `unit` 與最大持倉影響;S4 未給 `unit` 時 `uIni` 照記、`unit: null` 與 `uIni: undefined`／`null` 視同未給;S5 `uIni`／`unit` 無效即 reject(訊息固定、不含輸入值)且不建立 `fdData`;S7 經 `estimFinder` 傳遞(含數字字串);S8 加速核心(依 `settings.unit` 評估)+ 存檔前官方重跑:落地之 `settings.unit` 與重跑摘要一致,加速核心之摘要與官方之對應欄相同;每個策略之 `settings.unit` 各一份(核心就地改動不影響其他候選);S9 回測套件不含 `buildBaseUnitNotional`／`calcBaseUnitQuantity` 時(子行程以模組解析鉤子模擬;需 Node ≥ 20.6 或 18.19,不支援即略過):未給 `unit` 者照常求解、聚合入口可載入,給了者得明確之錯誤(只帶錯誤碼);該檔無預設匯出之函數時同類之錯誤;L1 日誌(給 `unit`、摘要缺欄、未給 `unit` 逐位不變);M1 新舊口徑混存(一方有一方無、規則三欄／緩衝／單位數各自不同、既有者無法解析即拒寫〔WS-FW-06〕、同口徑〔數字字串、記錄欄不同、取預設〕照舊比較、既有之 unit 為字串寫法者視為同口徑、`uIni` 不同不屬口徑、皆無、日誌未開、存檔前重跑換檔名) |
| `test/tools/noBaseUnitHook.mjs`、`test/tools/noBaseUnitRun.mjs`(新增,非測試檔) | S9 用:子行程以 `module.register` 解析鉤子模擬回測套件「缺檔」或「無預設匯出」;U1 用(`stub`):把以裸名取用之 `buildBaseUnitNotional` 換成「檢測同真實、回傳之 `unit` 為另一組固定值」之替身;`oldunit`(鉤子同缺檔):舊檔含 `unit` 而未給 `unit` 之本次拒寫(WS-FW-06) |
| 既有 `unit-*`(196 案) | 回歸:未給新選項之行為不變 |
| `unit-estimKeysBaseUnit`〈U1〉(新增 1 案) | 落地之 `settings.unit` 取自 `buildBaseUnitNotional` 之回傳(替身回傳 `stepSize` 0.01、`minQty` 0.02、`minNotional` 30、`buffer` 0.25、`units` 3,與輸入之轉型結果皆不同),交易規則之記錄欄(`asOf`、`source`)與 `unit` 之其他欄(`note`)原樣保留、鍵序不變 |
| `unit-estimKeysGridLevel`(新增,26 案) | WS-GL-09 未給新選項:可用值為 `rang(-2,2,40)` 各平移 ±10(82 點、依序;以 `funEndLoop` 所見之各粒子 `(ind, value)` 逐位比對)、還原取至小數 3 位、`solve` 之鍵與鍵序、`tkid` 不帶級距設定、檔名之雜湊輸入同既有;兩選項為 `null`／`undefined` 視同未給;`calcLevelNumTrade` 之回呼寫法(`[3, 30, 300].map(calcLevelNumTrade)`、聚合入口之同式、`Array.from(…, calcLevelNumTrade)`、帶索引與陣列之回呼)與第 2 參數為 `{}`／`null`／`undefined`／省略／`{ levelNumTradeBounds: null }` 皆同既有級距表;`genStrategyFileName` 之第 7 參數為 `null`／`{}` 同既有。WS-GL-01 ~ 03 入庫與評估之門檻皆為格點原值(含 -0.0005、1/3 與超出 ±2 者;數字字串轉為數值;凍結之輸入)、`solve.thsCond` 與鍵序、最佳解之解值為格點 ± vdir(vdir = 17.5);可用值為 `[...格點+vdir, ...格點−vdir]`(索引 < 2 倍格點數、依序;格點落於 ±2 內者 vdir 為 10、超出者放大)、多個 key 共用;無效(30 種,含未排序、平移後溢位〔平移量溢位、只有末點溢位、單點〕、平移後兩組皆合併與只有一組合併、稀疏陣列、超過 1,001 點)即 reject、訊息固定、不建 `fdData`、不載入數據;單點、含負零與恰 1,001 點之格點可用;解值非可用值時拋 `invalid x`(子行程以解析鉤子把 `w-optimization/src/omlPSO.mjs` 換成替身最佳化函數:送入可用值者照常寫檔〔鑑別前提〕、送入非可用值者拋錯且不寫檔、未給 `thsCond` 者同既有不拋);每個可用值之還原(替身依序評估 6 個可用值:前 3 個為 `'>'`、後 3 個為 `'<'`,門檻為對應格點原值;各 key 之可用值陣列非同一物件)。WS-GL-04 ~ 08 級距代碼之邊界(含首個下界 > 1、`cint` 與數字字串、整數字串下界、恰 101 個下界);`calcLevelNumTrade` 與 `genStrategyFileName` 之下界無效(19 種,含超過 101 個)即 throw;檔名 = `${mode}_${級距}_${md5(coin:interval:tid:級距@下界)}`、與預設之檔名不同(級距代碼同為 1 時亦然)、樣式同既有;`estimKeys` 之 `levelNumTrade`／`tkid`／檔名／`solve.levelNumTradeBounds`／`readStrategies` 讀回;同一設定照舊以等效年化比較;混用(既有預設級距 99% 之策略不被自訂級距 20% 者覆寫、兩組不同下界互不覆寫;鑑別前提:若同檔名則較差者不寫入、只剩 1 檔);存檔前重跑跨級距;無效即 reject;經 `estimFinder` 傳遞。WS-KN-01 標籤表(每根 1day 為 4hr 之 6 倍時間,含 `1day`);週期 1day 與 4hr 各 2,642 個依規則產生之鍵名:單鍵 tid 單射、剔除 `${interval}_` 不觸及任何鍵、5,000 組多鍵組合不重複、檔名對相異之(鍵, 級距設定, 級距)各相異;同一鍵名於兩週期之檔名不同;以每根 1day 之新名稱(含 `_1day`、`_6day`、`_180day`)求解(官方回測):tid、`ps`、`conds` 之鍵、`keyOhlc`、檔名、`levelNumTrade`、`tkid` 不重複(預設與自訂級距) |
| `unit-estimKeysTimeBasis`(新增,13 案) | WS-TB-01 契約(4 案):`package.json` 對 `w-trade-backtest` 之下限 ≥ 1.1.43;實際 `parseBarTime` 之回傳為 `{ intervalSec, timeBasis }`(鍵序、值與型別:未給為 `{ null, 'open' }`、數字字串轉為數值,11 種輸入)、無效者 throw 且訊息以 `invalid opt.intervalSec`／`invalid opt.timeBasis` 起頭;`estimKeys` 寫入 `settings` 之值即 `parseBarTime` 對同一輸入之回傳(值與型別,7 種輸入,只有給之鍵);無效之值(11 種,只用不受回測套件判準微調影響者:`0`、`-60`、`'1.5'`、`'abc'`、`true`、`[60]`、無效之 `timeBasis` 與 `'span'` 缺秒數)即 reject(只比對訊息之前綴、非數字之字串不回顯)、不建 `fdData`、不載入數據.不含舊版回測套件之拒絕與回傳形狀之替身案(裁定不留舊版分支).WS-TB-02、03 未給／`null`／`undefined` 時 `settings` 之鍵同既有;只給 `intervalSec`(數字字串轉為數值)或只給 `timeBasis: 'open'`:`settings` 多一鍵、以檔內與去掉該鍵之 `settings` 重放之摘要皆與檔內相同;`'span'`:`settings` 帶兩鍵、官方重放相符、與 `'open'` 之回測天數皆不同(鑑別前提:合成之 4hr 末根為 20:00);與 `unit` 併用之鍵序。WS-TB-04 只差 `intervalSec`(`'open'`)者 4 組皆不覆寫既有 99%、無時間口徑之警告;`'span'` 與 `'open'`(雙向)、`'span'` 與 `'open'`+`intervalSec`、`'span'` 之秒數不同 4 組皆以 20% 覆寫並記警告(只帶檔名);既有檔之 `timeBasis` 無法解讀者拒寫(WS-FW-06);同一 `'span'` 口徑照舊比較(數字字串之秒數同口徑)。WS-TB-05 加速核心收到含兩鍵之 `settings`,其交易次數、勝率、回測天數、等效年化與存檔前官方重跑之摘要相同 |
| `unit-estimKeysGuard`(新增,14 案) | WS-TP-01 `thsTp`、`thsSl`:未給／`null`／`undefined`／空陣列採 1 ~ 10(`solve` 記預設、各候選之止盈止損為 0.01 ~ 0.1);有效候選(數字字串與帶空白者轉為數值後使用與落地〔`solve.thsTp`、`settings`〕、凍結之輸入不變);取捨邊界(0.05 取至小數 3 位為 0.001 可用、0.04999 取捨後為 0 無效;前提斷言兩者取捨後一正一零);無效(各 33 種 × `thsTp`、`thsSl`:非陣列〔含類陣列物件〕、稀疏陣列、元素為 `0`／負數／`-0`／`NaN`／`Infinity`／非數字字串／`'0x10'`／`'1e999'`／布林／`null`／`undefined`／巢狀／包裝物件／BigInt／取捨後為 0〔`0.04`、`0.049`、`1e-9`、`'1e-400'`〕)即 reject、訊息固定不含輸入值、不建 `fdData`、數據資料夾不存在亦先得此錯誤,兩者皆無效先報 `thsTp`;經 `estimFinder` 傳遞。WS-TP-02 `thNumTrade`／`thRWin`／`thREquivalentCumuProfitOrLossFinalNormYear` 無效(字串、物件、陣列、布林、`null`、`undefined`)不拋、採預設並記於 `solve`。WS-KN-02:鑑別前提(`btc_4hr_ma_1day` 與 `ma_1day` 之 `tid`、檔名同而 `keys` 不同)下,舊檔 `keys` 不同即 throw `hash collision`、既有檔逐位不變(即使本次較佳;訊息不含 `keys` 原值);`keys` 相同時較佳者覆寫、較差者不寫;多個 key 時只有第二個不同亦 throw;順序不同者兩檔並存;舊檔無 `keys`(缺欄、字串、`null`)不比對;比對先於基礎單位口徑之判斷(口徑不同而 `keys` 亦不同仍 throw;同 `keys` 口徑不同照舊覆寫為鑑別前提);存檔前重跑使檔名改變後之重檢(第二處 `checkSavable`)亦 throw、舊檔不變 |
| `test/tools/gridLevelHook.mjs`、`test/tools/gridLevelRun.mjs`(新增,非測試檔) | 子行程以 `module.register` 解析鉤子:`omlOk`／`omlBad` 把 `w-optimization/src/omlPSO.mjs` 換成只評估一次之替身(後者送入非可用值);`omlAll` 換成依序評估最後一個設計變數全部可用值之替身(驗各可用值之還原符號與門檻、各 key 之可用值陣列各一份副本) |
| `unit-estimKeysWriteFail`(新增,22 案) | WS-FW-01 `fdData` 含 NUL(4 個進入點各於入口,先於讀取選項、回呼、載入數據;非字串者為 WS-FW-08 之訊息).WS-FW-02 建夾失敗(既有檔案、上層為檔案、`mkdir` 之 `EACCES`、指向已不存在資料夾之連結)reject 固定訊息與 code 且先於載入數據;建夾回報失敗但夾已存在、多層路徑照常寫入.WS-FW-03 寫到一半失敗(`ENOSPC`)、改名持續占用(重試 10 次)、暫時占用後成功、目標位置是資料夾(讀舊檔 `EISDIR`,WS-FW-06)、摘要無法序列化、第 3 次寫檔失敗、存檔前重跑後失敗、五種演算法、三個上層進入點:reject 固定訊息與 code、既有檔逐位元組不變、不留暫存檔、其後不再寫.WS-FW-04、05 只寫暫存檔再改名、內容格式、寫入中與殘留之暫存檔 `readStrategies` 不列出、名稱不符樣式者照舊 |
| `unit-estimKeysRefuse`(34 案;持檔與掛載點型二案僅 Windows) | WS-FW-06 舊檔非 json(截斷、空、亂碼;新解較差或較佳)、非物件、缺或無法解讀之績效欄(`E_PARSE`);可解讀之舊值(空字串、帶空白、指數)照舊比較;口徑不同者照舊覆寫;舊檔口徑無法解讀(`settings` 缺漏或非物件、`summary` 非物件、`unit` 17 種壞值〔本次未給與給 `unit`〕、`timeBasis` 7 種、`span` 之 `intervalSec` 8 種〔本次 open 與 span〕、一項不同而另一項無法解讀)皆拒且舊檔不變;可解讀之同口徑寫法(缺／`null`、`open` 之任意 `intervalSec`、字串寫法)照舊比較、可解讀而不同者覆寫;子行程模擬解析檔取不到時拒寫;注入讀取失敗(`EBUSY`、`EPERM`、`EACCES`、`EIO`、無碼);子行程獨占持有(`EBUSY`)與一般持有(較差不寫、較佳改名 `EPERM`);舊檔不存在照寫;重跑換檔名之重檢;各案舊檔逐位元組不變、不留暫存檔.WS-FW-07 junction(含尾端分隔字元、相對路徑)、掛載點型(含末段 `.` 之寫法)之寫入端與 `readStrategies` 皆拒、指向處不變;3 個上層進入點先於回呼與選項;進入點檢測後才成連結者;本身之狀態讀不到者(4 個進入點各 4 種錯誤碼,與求解期間逐次注入)不報為連結、先於載入數據與回呼即拒、既有檔不變;跟隨連結後之狀態讀不到者(4 個進入點 × 實體夾／連結／尚不存在 × 4 種錯誤碼 × 本身亦讀不到或只有跟隨後讀不到)同樣拒收,`chkNotLinkFolder` 對所指不存在之 4 種錯誤碼、空字串與含 NUL 者不拋(下游各自處置);本身讀不到而跟隨後不是資料夾者(檔案、尚不存在、懸空連結)於入口即以讀不到之訊息拒收而不建夾、進入點檢測之後才變為讀不到者亦不先建夾;檢測先於任何選項之讀取;寫入端逐次注入之實跑(24 案);上層經連結照常;指向不存在、檔案、非字串、含 NUL 之讀取行為不變 |
| `test/tools/strategyFs.mjs`、`test/tools/holdFileRun.mjs`(新增,非測試檔) | 上二檔之共用工具(替身核心與 `fs` 注入、固定訊息斷言、子行程持檔);持檔子行程 20 秒自行結束 |

| `unit-ott`(6 案;對相依 `w-trade-backtest/src/ott.mjs` 之契約測試) | WS-DT-02:六個主機時區(Asia/Taipei、UTC、America/New_York、Europe/London、Australia/Lord_Howe、Pacific/Apia;子行程以 `env.TZ` 指定並斷言 `getTimezoneOffset()` 已生效)× 九個固定瞬時(四個為各時區之日光節約空窗與整日跳過之台北牆鐘時刻,另跨年、閏日、非閏世紀年 2100 之跨月、日末含毫秒、台北 1979 年夏令時間之 UTC+9),`nowTpeStr`、`nowTpeStrp`(含作為 `map` 回呼而收到引數時)皆為手算之台北時間;每瞬時先取 `nowTpeStrp`,兩函數互不依賴呼叫先後 |
| `test/tools/nowRunner.mjs`(非測試檔) | `unit-ott` 之子行程:固定「現在」(換 `Date`)後取 `w-trade-backtest/src/ott.mjs` 之 `nowTpeStr`、`nowTpeStrp` |
| `unit-hostTz`(新增,7 案) | WS-DT-04:UTC、Asia/Taipei、America/New_York 之子行程以固定「現在」(台北 2025-03-09T02:30:00,紐約之日光節約空窗)、固定亂數各跑 `estimKeys`(30 分鐘 K 線 96 根,首末標籤 2025-03-09T02:30 與 03-11T02:00;`'open'` 之回測天數 1、`'span'` 為 2);各主機之 `ott()`、`ott(空窗標籤)` 與其 `utc()` 為台北時刻;`solve.timeSolved`、`summary.timeTest`、`summary.btDays` 為台北牆鐘之值;三主機之求解結果(含 `stopMode`、`stopExecutions`)與策略檔原文逐字相同.子行程先清除策略夾,前次殘留之檔不得充當本次寫出 |
| `test/tools/hostTzRun.mjs`(新增,非測試檔) | `unit-hostTz` 之子行程 |
| `unit-estimKeys`〈求解時間solve.timeSolved〉(新增 1 案) | WS-DT-03:注入之 `ott()` 回傳固定時刻(2031 年)之非台北時區物件(UTC)時,落地之 `solve.timeSolved` 即其 `YYYY-MM-DDTHH:mm:ss`(不另轉時區、不另取現在) |
| `unit-estimKeys`〈注入後求解全程改用自訂函數…〉(改 1 案) | WS-PF-02:自訂核心之呼叫次數 = 相異策略數(以 `conds` 與 `settings` 計),且 ≤ 最佳化函數之評估次數(`stopExecutions`);原斷言「呼叫次數 = `stopExecutions`」為改前之行為 |
| `unit-rejectMessage`(新增,7 案) | WS-FW-08 四個進入點之 35 個位置參數 × 8 種無效值、`numTrade`、雜湊碰撞之訊息逐字相等且既有檔不變;WS-FW-09 重跑期間他寫入者寫入較佳者不覆寫(原無同名檔與原有較差者)、較差者照常覆寫、讀不出者拒絕、含基礎單位者(須先載入解讀函數)依口徑覆寫、同一行程同時求解兩次皆留下較佳者 |
| `unit-estimKeysPerf`(新增,31 案,含鉤子前提 1 案) | WS-PF-01 ~ 03(子行程以解析鉤子把 `w-optimization/src/omlPSO.mjs` 換成依序評估指定設計變數組之替身;各情境另以類陣列物件〔非陣列,不記憶〕送入同一序列作「每次皆評估」之對照,回傳值、日誌、策略檔與之相同;以 `fs.readFileSync`／`fs.renameSync` 計策略檔之讀寫次數):未達門檻之重複、達門檻且已知不覆寫之重複(日誌序號與摘要)、重跑寫入較低值後之重複(序列 A,A,B 與 A,B,A)、重跑換檔名而原檔名之值未知、回傳核心之適應值(非重跑者)、記憶只在同一次呼叫內、`-0` 與 `0`、串接單射(`[0.1,0.21,10.1]` 與 `[0.1,0.2,110.1]`)、含非 number 元素者不記憶;下界:同口徑既有較佳者(含與已知值相等者免讀)、口徑不同者照舊覆寫(含本次未寫該檔者其值不作下界)、寫入之值不可解讀(`E_PARSE`)、摘要帶 `toJSON`(下界取寫出之值,含先前已記者改記)、該欄逐次讀取回不同值(下界取寫出之值,較佳者照常覆寫)、寫出之摘要不含該欄(原型之存取器、自有但不可列舉;含先前已記者刪除)者照常讀檔而拒寫。WS-PF-07 `opt` 各鍵為存取器時各讀一次、傳給最佳化函數者之鍵與順序(含 `Symbol` 鍵)同 `{ ...opt }`、值為首次讀得者(替身最佳化函數記錄其收到之 `opt`;另以真實最佳化函數核對結果與一般物件者相同)。WS-PF-04 `ott()`(取現在)之呼叫次數 = 寫檔次數(固定亂數)、`timeSolved` 為 `solve` 之末鍵。WS-PF-05 摘要之只供日誌之欄位以存取器計次:`useShowLog` 為 `false`／`undefined`／`null`／`0` 時 0 次,`true` 與 `1` 時照常組摘要並記日誌。WS-PF-06 給 `provideData`(以 `this` 取內部提供者之替身)而序列夾為空,與未給者之 `bestSolution`、`stopExecutions`、策略檔相同、建構函數只呼叫一次且引數為本次之時間窗;共用同一提供者之第 2 次呼叫不讀序列檔;`null`／`undefined` 同未給;無效 19 種(含帶建構函數之陣列與函數、存取器拋錯、已撤銷之 Proxy、`get` 陷阱拋錯)與 `opt` 之存取器拋錯皆 reject 固定訊息(不含輸入值)、不建 `fdData`、不讀序列檔;建構函數之回傳非函數(5 種 × 同步／非同步)reject 同一訊息且不寫策略檔,建構函數拋錯者原樣上拋;經 `estimFinder` 傳遞 |
| `test/tools/evalSeqHook.mjs`、`test/tools/evalSeqRun.mjs`(新增,非測試檔) | `unit-estimKeysPerf` 之子行程:前者為解析鉤子(替身最佳化函數自 `globalThis.__evalSeq` 依序以 `await` 評估,收到之 `opt` 記於 `globalThis.__evalOpt`),後者執行各情境並以最後一行 JSON 輸出 |
| `unit-estimFinderRandom`(新增,21 案) | WS-RD-01 無效之 `opt.random` 12 種(`true`、`false`、`0`、`1`、`NaN`、`''`、`'x'`、`{}`、`[]`、包裝物件、`Symbol` 與其包裝物件)於 `estimFinder`、`estimComps` 皆 reject 固定訊息、不建 `fdData`、先於載入數據;`檢測次序(`fdData` 與 `opt.random` 皆無效時得 `fdData` 之錯誤,即 `chkFdData` 先於 `chkRandom`);`undefined`／`null` 與未給相同(停在同一處之資料範圍檢核).WS-RD-02 方向(`0`、`0.4999` 為 `long`,`0.5`、`0.9999` 為 `short`);組成(取第 0、4、12、17 種,以各類 key 之個數驗;小於 1 之最大雙精度值取末種);取整之公式(`randIntOf` 於 4 組 `[lo, hi]` 之各整數之區間之下緣之上與上緣之下皆取到該整數、`random` 回 1 時鉗制至 `hi`、只有一個候選時不取值;`randIntsNdpOf` 之手算);挑 key 之手算(序列 `[0.6, 0.1, 0.7]` 於一般類 4 個挑 2 個、指數類 2 個挑 1 個得 `[一般[2], 一般[1], 指數[1]]`);挑之個數多於候選者只取候選數(且只取 1 次值);各類只有一個候選者不取值;選組成之取值處(`estimFinder`)為 `floor(r * 18)` 而非四捨五入(r = 0.03、0.97)且 r = 1 時鉗制至末個;已給 `mode` 而未給 `comps` 時首個取值即用於選組成;成交量類(2 個 key 挑 2 個)依一般、指數、成交量之序取值(序列 `[0.6, 0.9, 0.1]`);`randIntsNdpOf` 另以 `[0.2, 0.2, 0.2]` 手算(各步取整為 floor、非四捨五入);候選為 0 個之類別 reject `invalid vstart: must be <= vend` 且不取值(同未給);其後之序列原樣交給最佳化函數(與先取 3 值後以同一函數直接呼叫 `estimKeys` 所評估之序列相同);給了 `random` 而未寫策略檔之求解 `Math.random` 一次都不被呼叫(對照:未給時被呼叫;寫策略檔時暫存檔名另耗用,見 WS-RD-03).WS-RD-03 未給時方向只取 1 次 `Math.random`(替身序列 `[0.75, 0.25]` 得 `short`,多取一次則得 `long`),且選組成(lodash `sample`)與挑 key(wsemi `randomIntsNdpRange`)之取值來源與次序不變(子行程以 `test/tools/unsetRandomPreload.mjs` 先固定 `Math.random` 再載入套件〔lodash 於載入時即捕捉它〕,以 `test/tools/unsetRandomRun.mjs` 驅動,與 2.0.77 之取值方式於同一序列重算比對;序列使「挑 key 改經少取一次之 Fisher–Yates」之結果不同,由案內斷言守住;同一子行程另驗給了 `random` 時 `Math.random`〔含 lodash 於載入時捕捉者〕取用 0 次且求解確有多次評估——進程內之計數案只及載入後換上之 `Math.random`).WS-RD-04 同種子連續 3 次寫入同一夾兩回之策略庫逐位相同(官方核心,時刻欄除外)、異種子不同(前提:策略庫非空) |
| `test/tools/mutRandom.mjs`、`unsetRandomPreload.mjs`、`unsetRandomRun.mjs`(新增,非測試檔,不入全套) | `mutRandom.mjs`:`opt.random` 之變異驗證(鏡像根複本逐項植入單點缺陷跑 `unit-estimFinderRandom`;40 項,見 §12);`unsetRandomPreload.mjs` 與 `unsetRandomRun.mjs`:供 `unit-estimFinderRandom` 之子行程案(先固定 `Math.random` 再載入套件;重算未給時之取值並驗給了時取用 0 次).修改 `src/_random.mjs`、`estimFinder.mjs`、`estimComps.mjs` 之取值相關行後須跑 `mutRandom.mjs` |
| `test/tools/abSolve.mjs`、`test/tools/abSolveSide.mjs`(新增,非測試檔,不入全套) | 求解結果之前後對拍(WS-PF 之「逐位相同」):`node test/tools/abSolve.mjs <舊src夾> <新src夾> <工作夾> [--provide] [--selftest] [--scenes a,b]`;10 情境(RGA 預設、加速核心+存檔前重跑、DE 格點、PSO 基礎單位與時間口徑、同夾連續兩次含口徑覆寫、重跑換檔名、ACO、`estimFinder`(給 `opt.random`)、`estimFinder`(未給 `opt.random`,3 次;WS-RD-04)——以上皆 `useShowLog:true`;另 RGA 官方回測 `useShowLog:false` 同夾兩次),比回傳值、日誌與整個輸出樹(只遮 `solve.timeSolved`、`summary.timeTest`);各情境之子行程於載入任何套件前以計數之固定序列替換 `Math.random`、載入期間凍結 `Date`(wsemi 之 `random` 以載入時刻為種子),`Math.random` 之耗用次數記於 `ret.txt` 末行並參與比對;`estimFinder`(給 `opt.random`)情境之結果與 WS-RD 以前之版本不同(方向、組成與挑 key 改經 `opt.random`,預期之差異),與該等版本對拍時以 `--scenes` 略去之;`--provide` 另比給 `opt.provideData` 與不給;`--selftest` 驗比對器(多一檔、少一檔、改一個數字、改一行日誌判不同,只改時刻欄判相同);離開碼 0 相同、1 有差異、2 執行失敗.修改 `estimKeys` 之求解流程後須跑 |

單檔指令:`npx mocha test/unit-estimKeysBaseUnit.test.mjs --no-parallel --timeout 180000`(`unit-estimKeysGridLevel`、`unit-estimKeysTimeBasis`、`unit-estimKeysGuard`、`unit-ott`、`unit-hostTz` 同式);全套:`npm test`.

## 3. 條件門檻之格點與交易次數之級距(`opt.thsCond`、`opt.levelNumTradeBounds`)

需求出處:使用端(較長之 K 線週期——例如日線——之訓練期根數少、交易次數少,預設級距之高級距到不了、低級距過粗;不同週期或尺度之因子需要不同之門檻範圍與步長).上游規格:`dspec` 〈輸入參數之檢測機制〉K4(檢測之值即使用之值)、K7(數字類收數字字串)、V19(訊息格式)、V20(不回顯輸入值).

- **WS-GL-01 `opt.thsCond` 之檢測與轉換**:`null`／`undefined`／空陣列為未給(空陣列於 2.0.95 以前為無效;與 `w-trade-strategy` 之各陣列選項一致);給予者須為陣列且至多 1,001 點(格點全量記於每個策略檔之 `solve.thsCond`,故設上限),各元素以 `isenum` 判定(數字或數字字串)、`cdbl` 轉為數值,轉換後嚴格遞增(於平移後之兩組檢查:平移為單調之運算,平移後嚴格遞增即原值嚴格遞增);各元素只讀一次;回傳新陣列(不改呼叫端).無效(非陣列、元素無效、非嚴格遞增〔含重複、`0` 與 `-0`〕、超過 1,001 點、平移後溢位或相鄰點無法以雙精度分辨〔WS-GL-02〕)即 throw `invalid opt.thsCond: must be a non-empty array of at most 1001 strictly increasing finite numbers`(不帶值),於建立 `fdData` 與載入數據之前(經 `estimPicks` 系列呼叫時,指標 key 之列舉與篩選回呼先於檢測,仍先於建夾與寫檔).
  - 盤點:`git grep -n "thsCond" src/`.站點全集:`parseThsCond`(定義 1 處、呼叫 1 處)、設計變數之建立 1 處、還原 1 處、`solve` 1 處.
  - 測試:`unit-estimKeysGridLevel`〈WS-GL-01 ~ 03〉.
- **WS-GL-02 編碼與還原**:給 `thsCond` 時每個 key 之設計變數為 `{ values: [...格點+vdir, ...格點−vdir], n: 2 × 格點數 }`(各 key 各一份副本),`vdir = max(max|格點|, 2) × 5`(格點落於 ±2 內者同為 10;解值 > 0 為 `>`、< 0 為 `<`);兩組平移後各須嚴格遞增且為有限數.還原以 `Map(可用值 → { sym, th })` 查表,`th` 為格點原值(不經浮點運算、不取捨小數位);查不到(解值非可用值)同既有之 `invalid x`(正常路徑不會發生:各演算法以索引取可用值、局部搜尋取最近之可用值;測試以替身最佳化函數走此路徑).
  - 為何:w-optimization 以索引取值、`n` 須等於可用值數(`_validateDps`);局部搜尋依數值距離取最近之可用值,平移編碼保留距離之意義;查表使入庫之門檻逐位為所給格點.
- **WS-GL-03 記錄**:給 `thsCond` 時策略檔之 `solve` 於 `thsSl` 之後記轉為數值之 `thsCond`;未給不記.`thsCond` 不入 `tkid` 與檔名(屬搜尋空間,同 `thsTp`、`thsSl`).
- **WS-GL-04 級距設定之檢測與轉換**:`estimKeys` 之 `opt.levelNumTradeBounds`、`calcLevelNumTrade` 之第 2 參數(設定物件)之 `opt.levelNumTradeBounds`、`genStrategyFileName` 之第 7 參數(設定物件)之 `opt.levelNumTradeBounds` 共用 `src/_levelNumTradeBounds.mjs` 之 `parseLevelNumTradeBounds`:`null`／`undefined`／空陣列為未給(空陣列同 WS-GL-01);給予者須為陣列且至多 101 個(下界記於每個策略檔之 `tkid` 與 `solve`,故設上限),各元素以 `iseint(v, { min: 1 })` 判定、`cint` 轉為數值,轉換後嚴格遞增;無效即 throw `invalid opt.levelNumTradeBounds: must be a non-empty array of at most 101 strictly increasing positive integers`(不帶值),`estimKeys` 於建立 `fdData` 與載入數據之前.
  - **呼叫形狀不變**:`calcLevelNumTrade` 之第 2 參數為設定物件(以 `get(opt, 'levelNumTradeBounds', null)` 取值),非物件者(例如作為 `arr.map(calcLevelNumTrade)`、`Array.from(arr, calcLevelNumTrade)` 之回呼時所收之索引)視為未給 ⇒ 既有之回呼寫法照舊可用、結果同既有.不得改為位置參數(位置參數會使回呼之索引被當成級距設定而拋錯).
  - 盤點:`git grep -n "levelNumTradeBounds" src/`.站點全集:`calcLevelNumTrade` 1 處、`genStrategyFileName` 1 處、`estimKeys` 之解析 1 處、`genRes`(級距、`tkid`)2 處、`genStrategyFileName` 之呼叫 2 處(經 `optFn`)、`solve` 1 處.
- **WS-GL-05 級距代碼**:給級距設定時,代碼 = 不大於交易次數(`cint` 後)之最大下界;小於首個下界(含 ≤ 0)者為 0;末級距不設上限.未給時為既有之級距表(不變).
  - 測試:`unit-estimKeysGridLevel`〈WS-GL-04 ~ 08〉.
- **WS-GL-06 `tkid` 與檔名**:`tkid = ${tid}:${tagLevelNumTrade(級距, 下界)}`,`tagLevelNumTrade` 於未給時為級距代碼本身、給予時為 `${級距}@${下界以逗號串接}`;檔名 = `${mode}_${級距}_${md5(`${coin}:${interval}:${tid}:${tagLevelNumTrade(…)}`)前16碼}.json`(未給時與既有逐位相同).`tkid` 與雜湊輸入之組成只有 `tagLevelNumTrade` 一處.
- **WS-GL-07 混用之防呆**:級距設定不同者之 `tkid` 與檔名必不相同 ⇒ 同一資料夾混用時各自去重、互不覆寫(既有庫之策略不被另一種級距設定之策略覆寫);覆寫前之身分驗證比對含設定之 `tkid`.同一設定之同 `tkid` 照舊以等效年化比較.不設硬性阻擋(拒絕混用須資料夾標記或列舉全庫,見 state 之待辦).
- **WS-GL-08 記錄**:給級距設定時策略檔之 `solve` 記轉為數值之 `levelNumTradeBounds`(於 `thsSl`、`thsCond` 之後);未給不記.事後重算檔名者(例如策略庫重算工具)須以 `genStrategyFileName(…, { levelNumTradeBounds: solve.levelNumTradeBounds })` 傳入同一設定.
- **WS-GL-09 預設逐位不變**:未給兩選項(或為 `null`)時,可用值(含 `rang` 累加之浮點)、還原(`wround(…, 3)`)、級距、`tkid`、檔名、策略檔內容(含 `solve` 之鍵與鍵序)、存檔判斷、日誌、回傳之 `bestSolution` 皆與 2.0.42 逐位相同.
  - 測試:`unit-estimKeysGridLevel`〈WS-GL-09〉(套件內可固化之部分);與 2.0.42 之逐位對拍(固定亂數與時鐘,確定性函數表 + 8 段求解流程,含真實 4hr 與日線資料)為發布前之檢查,作法見 `sgud/exp/experience.md`.

## 4. 鍵名與期別

- **WS-KN-01 不依賴特定期別**:`src/` 內不得寫死因子之期別標籤或因子名稱、不得以期別標籤之樣式做判斷;週期字串(`interval`)只用於 K 線序列之 key、`tid`／`sid` 之縮寫(剔除 `${interval}_`)與檔名雜湊.鍵名之期別標籤依實際時間跨度換算時(例:每根 1day 之標籤為 4hr 標籤之 6 倍時間,含與週期字串同形之 `1day`;期別為鍵之末段),識別、檔名、去重與讀回正確且無碰撞.
  - 盤點:`git grep -n -E "[0-9]+(hr|day)|index_|_vbs_|interval" src/`;現況:只有 ①文件／範例與 ②週期字串,無第 ③ 類(2.0.42 盤點).`estimPicks` 依 `index_` 開頭與 `_vbs_` 分類,與期別無關.
  - 已知限制:剔除 `${interval}_` 依賴「期別為鍵之末段」之命名慣例;鍵之中段含 `${interval}_` 者會與去掉該段之鍵得同一 `tid` 與同一檔名(現行命名不產生此形);此碰撞由 WS-KN-02 攔下.
  - 測試:`unit-estimKeysGridLevel`〈WS-KN-01〉.
- **WS-KN-02 覆寫前比對舊檔之 `keys`**(Gitea #182;原為提案之防呆建議):同 `tkid` 已有策略檔時,`checkSavable` 除比對 `tkid`、`name`、`interval` 外,另比對舊檔之 `keys`(為陣列者,以 lodash `isEqual`,順序敏感)與本次相同;不同即同既有之碰撞 throw `hash collision: the existing strategy file has different keys`(WS-FW-08),既有檔不變.未碰撞(`keys` 相同)時行為不變(等效年化比較、口徑判斷);舊檔無 `keys`(缺欄或非陣列,如舊版所存)者不比對(同 `tkid`／`name`／`interval` 各欄之寬鬆處理).此比對先於基礎單位與時間口徑之判斷(口徑不同亦不得覆寫他組 `keys` 之策略).`checkSavable` 為單一函數,存檔前重跑之前之預查與寫入前之比較(2 處呼叫)同套.
  - 為何:`tid` 為 `keys` 縮寫而得,縮寫後相同而 `keys` 不同者之 `tkid`、檔名、`name`、`interval` 皆同,只比該三者看不出,兩組不同之 `keys` 會以等效年化互相覆寫而不報錯.
  - 盤點:`git grep -n "keysOld\|checkSavable(" src/estimKeys.mjs`.站點全集:定義 1 處、呼叫 2 處(皆已套).
  - 測試:`unit-estimKeysGuard`〈WS-KN-02〉(鑑別前提:K1 `btc_4hr_ma_1day` 與 K2 `ma_1day` 之 `tid`、`tkid`、檔名、`name`、`interval` 皆同而 `keys` 不同;無此規則時較佳者覆寫).

## 5. 每根 K 線之秒數與時間口徑(`opt.intervalSec`、`opt.timeBasis`)

需求出處:使用端(較長之 K 線週期以開盤時刻標籤計持倉天數與回測天數之偏差較大);回測套件新增策略 `settings` 之 `intervalSec`(每根秒數;單給不改任何績效數字)與 `timeBasis`(`'span'` 依實際時點計;須同時給 `intervalSec`).前提:相依之 `w-trade-backtest` ≥ 1.1.43(含 `src/barTime.mjs`,預設匯出 `parseBarTime`;`runStrategy`／快速評估支援此二鍵);`package.json` 之下限已 ≥ 1.1.43(現為 `^1.1.44`),**不留舊版回測套件之分支**(自有套件閉環,專案原則 14).上游規格:`dspec` 〈輸入參數之檢測機制〉K4、K7、V19、V20.

- **WS-TB-01 載入與檢測**:`opt.intervalSec`、`opt.timeBasis` 各只讀一次;皆為 `null`／`undefined` 時不檢測、不附加(同既有).給予任一者時,以 `import parseBarTime from 'w-trade-backtest/src/barTime.mjs'`(靜態匯入;預設匯出 `parseBarTime`)檢測 `{ intervalSec, timeBasis }`(名稱前綴 `'opt'`;判準與訊息由回測套件定,與其各路徑檢測 `settings` 者同一函數),無效即 throw(訊息以 `invalid opt.intervalSec` 或 `invalid opt.timeBasis` 起頭、不帶值),於建立 `fdData` 與載入數據之前.寫入 `settings` 之值為其回傳之 `{ intervalSec, timeBasis }`(`intervalSec` 為數值或 `null`、`timeBasis` 為 `'open'`／`'span'`).本套件之文件與測試不重述回測套件之判準(測試只比對訊息之前綴).
  - **不留舊版分支**(Gitea #182 裁定):不處理「回測套件不含 `src/barTime.mjs`」「無預設匯出」「回傳形狀不合」三種情形(提案原有之明確拒絕與回傳形狀驗證皆不採);改以**契約測試**直接核對實際 `parseBarTime` 之回傳(鍵序、值與型別)與 `estimKeys` 寫入之值相同,並核對 `package.json` 對 `w-trade-backtest` 之下限 ≥ 1.1.43.日後回測套件改動其回傳或訊息前綴時此測試轉紅.
  - 盤點:`git grep -n -E "intervalSec|timeBasis|barTime|parseBarTime" src/`;現況:頂層靜態匯入 1 處、呼叫 1 處.
  - 測試:`unit-estimKeysTimeBasis`〈WS-TB-01 契約〉(4 案).
- **WS-TB-02 附加於 `settings`**:只附加有給之鍵(值以 `parseBarTime` 回傳之轉型值為準:`intervalSec` 為數值、`timeBasis` 為 `'open'`／`'span'`),接於既有鍵(含 `unit`)之後,鍵序 `intervalSec`、`timeBasis`;每個策略同一值;未給時 `settings` 之鍵與鍵序逐位不變.檔名與 `tkid` 不帶此二鍵(交易次數不變 ⇒ 級距與檔名不變).
- **WS-TB-03 績效數字**:只給 `intervalSec`(或 `timeBasis` 為 `'open'`)時與未給相同;`'span'` 時依回測套件之 `'span'` 口徑(持倉天數、回測天數、等效年化改變),入庫門檻與適應值隨之.官方重放以檔內 `settings` 即得同一摘要.
  - 測試:〈WS-TB-02、03〉.
- **WS-TB-04 口徑判斷**:同 `tkid` 覆寫前(`checkSavable`)之口徑 = 基礎單位(WS-BU-08)+ 時間口徑.時間口徑之識別(`timeKeyOf`):缺 `timeBasis`(或 `null`)等同 `'open'`;`'open'` 時不計 `intervalSec`;`'span'` 為 `span:<秒數>`;無法解讀者(其他值、`'span'` 而秒數非正整數)不屬「不同」,依 WS-FW-06 拒寫(兩口徑皆先解讀再判不同:一項不同而另一項無法解讀亦拒寫).時間口徑不同 ⇒ 不比等效年化、以本次覆寫,`useShowLog` 為 `true` 時記一行 `警告: 既有策略與本次之時間口徑不同, 以本次口徑覆寫(不比較等效年化)`(第二引數只帶檔名);基礎單位不同者仍先記既有之基礎單位警告(訊息不變).
  - 為何 `'open'` 時不計 `intervalSec`:只給 `intervalSec` 不改任何績效數字;若計入,日後對既有庫傳入 `intervalSec` 時,既有策略會被不比等效年化地整批覆寫.
  - 使用之前提(文件):口徑不同即不比優劣而覆寫 ⇒ 同一資料夾之所有寫入者(含進行中之求解、重算、普測)須用同一時間口徑;口徑不一之寫入者會每輪把對方碰到之策略逐一改回己方口徑(可能變差).轉傳此二選項之上游須先支援,才可讓資料夾改用 `'span'`.`intervalSec` 須與 K 線之實際間距一致(本套件與回測套件皆不檢查).
  - 已知限制:口徑不同時不重放舊策略再比(無損遷移未做,宜與基礎單位之同形規則一併處理);覆寫只在 `useShowLog` 時留痕.
  - 測試:〈WS-TB-04〉.
- **WS-TB-05 自訂評估核心**:`funRunStrategyCustom`／`funRunStrategyCustomBeforeSave` 收到之 `strategy.settings` 含此二鍵,須依之計算(加速核心之 `evaluate` 原樣傳入 `settings` 即可).
  - 測試:〈WS-TB-05〉.

## 6. 止盈止損候選(`opt.thsTp`、`opt.thsSl`)

需求出處:使用端(Gitea #182);`w-trade-backtest` 1.1.43 起 `settings.rTakeProfit`、`settings.rStopLoss` 給了而非正數即拋.上游規格:`dspec` 〈輸入參數之檢測機制〉§11「影響下單數量或金額之 opt 視同安全相關 opt」(給了而無效即拒絕,不改用預設)、K3(篩選門檻維持無效用預設)、K4、K7、V17、V19、V20.

- **WS-TP-01 `opt.thsTp`、`opt.thsSl` 之檢測與轉換**:`null`／`undefined`／空陣列為未給(空陣列同 WS-GL-01),採預設 `[1, 2, …, 10]`(逐位同既有);給予者須為陣列(`Array.isArray`),各元素以 `isenum` 判定(數字或數字字串,K7)、`cdbl` 轉為數值(K4),且 `round(候選 / 100, 3) > 0`(即本套件實際取用之 `rTakeProfit`／`rStopLoss` 為正:不得為 `0`、負數,或小於 0.05——除以 100 取至小數 3 位後為 0);各元素只讀一次,回傳新陣列(不改呼叫端);轉換後之陣列落地於 `solve.thsTp`、`solve.thsSl`(數字字串不再原樣落地).無效即 throw `invalid opt.thsTp: must be a non-empty array of positive numbers that stay positive after rounding`(`thsSl` 同式;V19、不帶值 V20),先於建立 `fdData` 與載入數據(V17);兩者皆無效時先報 `thsTp`.
  - 為何拒絕而非改用預設:止盈止損影響下單之金額與回測結果,改用預設會使策略檔所記與呼叫端之意圖不符而無人察覺(dspec §11);且 `w-trade-backtest` ≥ 1.1.43 對 `settings.rTakeProfit`／`rStopLoss` 為 0 或負即拋,舊行為(靜默採預設、元素不檢)會使此類輸入在求解途中(建夾之後)才拋錯,或(舊回測套件)靜默寫出止盈止損為 0 或負之策略.
  - 盤點:`git grep -n "thsTp\|thsSl" src/estimKeys.mjs`.站點全集:選項解析 2 處(`parseThsPct`)、設計變數 2 處(`values = map(thsSl|thsTp, v => v / 100)`)、`solve` 記錄 2 處;皆用解析後之陣列.
  - 測試:`unit-estimKeysGuard`〈WS-TP-01〉(未給／null／undefined 同既有、有效候選與數字字串轉為數值、取捨邊界 0.05 與 0.04999、無效 33 種 × 2 選項、經 `estimFinder` 傳遞).
- **WS-TP-02 入庫篩選門檻維持無效用預設**:`thNumTrade`、`thRWin`、`thREquivalentCumuProfitOrLossFinalNormYear` 為入庫之篩選門檻(不影響下單金額),給了而無效時改用預設 1、0.5、0.15(`isnum` 判定,K3),不拋錯;`solve` 記實際採用之值(程式未改,測試固化).
  - 測試:`unit-estimKeysGuard`〈WS-TP-02〉.

## 7. 已知限制(Gitea #182 未涵蓋者;列於此供後續)

- **無損之口徑遷移**(提案 §11 第 4 點):基礎單位(WS-BU-08)與時間口徑(WS-TB-04)口徑不同時,現行不比優劣而以本次口徑覆寫,較差之新口徑解可能覆寫較佳之舊口徑解,口徑不一之寫入者會互相整批改寫.可改為「口徑不同時先以本次口徑重放既有檔之策略,同口徑比等效年化,較佳者以本次口徑寫回」(每次口徑不符多一次回測,遷移完成後即不再發生);宜兩種口徑一併處理,本案未做.
- **口徑覆寫之留痕**(提案 §11 第 5 點):警告只在 `useShowLog` 為 `true` 時輸出,回傳值不帶被覆寫之計數,事後無從得知發生過幾次;是否帶出計數或不論 `useShowLog` 皆輸出,待裁定,本案未做.
- 預設格點之解值(`bestSolution.ps[].value`)帶 `rang` 之累加誤差(例 `-9.799999999999999`),入庫之門檻因取 3 位小數而整潔;為保逐位不變未改(提案 §12 第 3 點).
- `intervalSec` 與 K 線之實際間距不符時,本套件與回測套件皆不檢查(提案 §12 第 4 點);檢查之落點宜在回測套件.
- 其餘入庫篩選門檻(`thNumTrade`、`thRWin`、`thREquivalentCumuProfitOrLossFinalNormYear`)無效時採預設、元素不報(WS-TP-02;提案 §12 第 2 點除 `thsTp`／`thsSl` 外).
- 格點之形式(顯式陣列,各 key 共用)、混用級距設定是否硬性阻擋(不阻擋、識別內帶設定):提出方已裁定,照提案.
- `opt.unit` 之動態載入(WS-BU-06,載入失敗拋 `opt.unit requires w-trade-backtest >= 1.1.40 …`)為既有之舊版容忍分支;回測套件下限已 ≥ 1.1.43 後該分支實際不可達,依主控「未給 `unit` 不載入該檔」之裁定保留(舊策略檔含 `unit` 而須解讀者另依 WS-FW-06 載入),是否改靜態匯入待裁定.

## 8. 列舉層數(呼叫 wsemi 列舉函數須明給層數,不依賴預設)

- **WS-FL-01**:`fsTreeFolder`、`fsTreeFolderWithHash`、`fsGetFilesInFolder`、`fsGetFilesWithHashInFolder`、`fsGetFoldersInFolder`(含各 `*Core`)之第 2 參數為 `opt` 物件;wsemi 1.9.80 起 `opt.levelLimit` 為有效正整數才限層,**未給即窮舉全部層級**(舊版預設 1 層),第 2 參數給了而非物件(如舊寫法之數字)拋 `invalid opt: must be an object`.本套件之呼叫點須明給 `{ levelLimit: n }`,不省略第 2 參數;`package.json` 之 `wsemi` 下限為 `^1.9.80`.
  - 語意:`readStrategies(fd, opt)` 只列舉 `fd` 第 1 層之檔案,子資料夾與其內檔案不列入(其 JSDoc 與測試規格同).
  - 盤點指令:`git grep -nE "\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(" -- . ':!dist' ':!docs'`;站點全集 1 處:`src/_fsData.mjs` 之 `listStrategyItems`(供 `readStrategies`)為 `{ levelLimit: 1 }`,已套;省略或數字為未套.
  - 測試:`test/unit-readStrategies.test.mjs`〈僅列第1層, 子資料夾與其內檔案皆不列入〉(第 1 層放策略 `aa`、子資料夾放策略 `bb`,斷言只回 1 筆且為 `aa`).變異(鏡像根,2026-11-26):省略第 2 參數、`{}`、`{ levelLimit: 2 }` 皆只使該案轉紅;舊寫法數字 `1` 使 27 案轉紅(拋 `invalid opt`);對照全綠.

## 9. 策略資料夾之建立、策略檔寫入與讀舊檔(失敗不靜默)

需求出處:使用端(寫檔不檢查 wsemi 回傳,寫入失敗靜默而使用端照常寫後續檔;同一輪裁定:舊策略檔讀不出不得覆寫、不以目錄連結作策略夾).上游規格:`dspec` 〈輸入參數之檢測機制〉§11〈寫入或刪除目標之路徑 opt 比照〉(本套件之寫入目標為必須參數 `fdData`,給了而無效即拒)、V19、V20;專案原則 3(無法判讀時取最嚴之解讀:拒存).建夾、寫檔與讀舊檔之單一擁有者為 `src/_fsData.mjs`(內部用).

- **WS-FW-01 `fdData` 之檢測**:`estimKeys`、`estimPicks`、`estimComps`、`estimFinder` 於入口以 `chkFdData` 檢測:非字串或空字串 throw `invalid fdData: must be a non-empty string`(WS-FW-08);含 NUL 字元者 throw `invalid fdData: must not contain a NUL character`(不帶值);指向資料夾之連結依 WS-FW-07;皆先於讀取選項、呼叫回呼、載入數據與寫入.
- **WS-FW-02 建立 `fdData`**:`ensureFdData` 於 `path.resolve(fdData)`(同寫檔位置)不是實體資料夾時以 wsemi `fsCreateFolder` 建立,結果以 `chkFsResult` 檢查,失敗即 reject `invalid fdData: must allow creating the folder`(固定訊息;系統錯誤碼在 `err.code`),於載入數據之前.建夾回報失敗但已是實體資料夾者(他行程同時建立)不算失敗;指向已不存在資料夾之連結、檔案屬建夾失敗.
- **WS-FW-03 寫策略檔之失敗**:`writeStrategy` 之任何失敗(序列化、寫暫存檔、改名)一律 throw `invalid fdData: must allow writing strategy files`(code 同上),由適應函數向外傳,`estimKeys` reject、求解中止、其後不再寫檔;既有檔不變、不留暫存檔.改名遇占用類錯誤(`EPERM`、`EBUSY`、`EACCES`;Windows 下目標檔被他行程開著)重試至多 10 次(`RETRIES_RENAME`,間隔 50、100、…、500 毫秒);不退回就地覆寫.五種演算法與三個上層進入點皆原樣 reject.
- **WS-FW-04 暫存檔改名**:策略檔以 wsemi `fsWriteTextAtomic` 寫出(同資料夾暫存檔再改名),不就地寫目標;內容為 `JSON.stringify(res, null, 2)`(與原 `fsWriteJson(…, { useFormat: true })` 逐位元組相同).
- **WS-FW-05 讀取端略過暫存檔**:`readStrategies` 不列出名稱為 `<雜湊格式策略檔名>.<pid>-<時間戳>-<隨機碼>.tmp`(`ptnTmpStrategy`)之檔(寫入中或行程中止所殘留);其他名稱之檔照舊.樣式依 wsemi 之暫存檔命名,測試以實際寫入時之暫存檔名核對.
- **WS-FW-06 舊策略檔讀不出可比較之內容時拒寫**:覆寫前(`checkSavable`,存檔前重跑之前之預查與寫入前之比較,WS-FW-09)以 `readStrategyOld` 讀目標檔:讀取回 `ENOENT` 即無舊檔,照常寫入;其他讀取失敗(被他行程獨占 `EBUSY`、無權限 `EPERM`／`EACCES`、目標是資料夾 `EISDIR` 等)reject `invalid fdData: must allow reading existing strategy files`,`code` 為系統錯誤碼(無碼者 `E_READ`);非 json、非物件者 `code` 為 `E_PARSE`.通過身分(`tkid`／`name`／`interval`／`keys`)判斷後,先解讀舊檔之口徑(`readBasisOld`),以下任一 ⇒ `E_PARSE`:`settings` 非一般物件(含缺漏);`settings.unit` 有值(非 `null`)而 `buildBaseUnitNotional` 解析拋錯或該檔載入失敗(本次未給 `opt.unit` 時於此才載入,WS-BU-06);`settings.timeBasis` 非缺漏／`null`／`'open'`／`'span'`;`'span'` 而 `intervalSec` 非正整數(`'open'` 時不看 `intervalSec`).兩口徑皆可解讀而不同者依 WS-BU-08、WS-TB-04 覆寫(不比較,故不讀舊績效欄);要比較等效年化時,舊值須為空字串(無交易,視為 0)或含 `%` 且剔除後為有效數字之字串(`chkRatioOld`,與 `p2r` 之解讀一致),否則同上 `E_PARSE`(缺 `summary`、缺欄、數值型別亦屬之).拒寫即求解中止,舊檔不變、不留暫存檔;不重試讀取.身分欄(`tkid`／`name`／`interval`／`keys`)缺漏或型別不合者照舊不比對(WS-KN-02:非比較新舊解所需,為雜湊碰撞之額外防護).
- **WS-FW-07 策略夾不得為指向資料夾之連結**:`chkNotLinkFolder` 以 `path.resolve` 後「本身之種類(`kindSelf`,內以 wsemi `fsGetEntryKind`)為連結而跟隨連結為資料夾」判定(含符號連結、junction、掛載點型目錄連結;他行程同時建立之實體夾,其本身之種類不是連結,不誤判).**本身之狀態一律先讀,不以「跟隨後是資料夾」為前提**:以之為前提者,既有之檔案與尚不存在者讀不到時即放行,其後先建出資料夾才失敗,或報為建夾失敗.跟隨後或本身之狀態讀不到(權限、占用、開檔數過多等)者無從得知是否為連結,不報為連結,亦不放行:寫入端與讀取端皆 throw `failed to read the strategy folder`,系統錯誤碼在 `err.code`.本身或跟隨後之錯誤碼為 `ENOENT`、`ENOTDIR`、`ELOOP`、`ENAMETOOLONG`(單一常數 `CODES_ABSENT`)者為不存在(含懸空或循環之連結),不屬讀不到.寫入端四個進入點(`chkFdData`)與建夾前(`ensureFdData`;**檢測須先於 `fsCreateFolder`**)throw `invalid fdData: must not be a link to a folder`;`readStrategies` throw `invalid fd: must not be a link to a folder`(非字串、含 NUL、不存在、檔案、指向已不存在資料夾之連結者照舊回空陣列).只判定末段:上層路徑經連結者不受限.`path.resolve` 不可省:Windows 上 wsemi 對末段為 `.` 之路徑不核對掛載點(`<掛載點>\.` 會被當實體夾).
- 為何改名重試 10 次:2026-11-30 探測中,1 個讀者持續讀單一檔時預設 3 次有部分寫入失敗、10 次皆成功;掃描多檔時兩者皆 0 失敗;2 個讀者不停讀同一檔之極端情境兩者仍多數失敗(數字見經驗檔)——重試只降低機率,仍失敗即 reject.
- **WS-FW-08 拒絕訊息不含輸入值**(跨套件規格〈輸入參數之檢測機制〉V20):四個進入點之位置參數、`calcLevelNumTrade` 之 `numTrade` 與覆寫前之雜湊碰撞,訊息一律為固定文字,不內插輸入值、檔名、路徑或既有檔之內容:`name`、`symbol`、`interval`、`fdOhlc`、`fdParam`、`timeStart`、`timeEnd`、`fdData` 為 `invalid <名稱>: must be a non-empty string`;`mode` 為 `invalid mode: must be 'long' or 'short'`;`keys` 為 `invalid keys: must be a non-empty array`;`comps`(非字串與段數不為 3 皆同)為 `invalid comps: must be a string 'a,b,c' of three counts`;`numTrade` 為 `invalid numTrade: must be a number`;碰撞為 `hash collision: the existing strategy file has different keys` 或 `… has a different tkid, name or interval`.
  - 盤點:`git grep -n -F "${" -- src | grep -E "Error\("`,命中須只有以程式常數代入者(`invalid ${name}: …` 之 `name` 為呼叫端之常數、上限常數、經格式檢查之系統錯誤碼).站點全集(本輪):`_fsData.mjs` 1、`calcLevelNumTrade.mjs` 1、`estimComps.mjs` 10、`estimFinder.mjs` 5、`estimKeys.mjs` 11、`estimPicks.mjs` 8,皆已套.刻意不套:`readStrategies` 對無效 `fd` 印出之 `invalid fd[…]`(主控台之提示而非錯誤,WS-RS-04).
  - 測試:`unit-rejectMessage`〈WS-FW-08〉(每一參數 × 8 種無效值,含 `Symbol` 與無原型物件等轉字串即拋錯者).
- **WS-FW-09 寫入前重做比較**:存檔前重跑為非同步,重跑前之預查結果於重跑後可能已過時.是否寫入一律以**寫入前之比較**為準:於同一段同步程式內重讀同名檔 → 身分、`keys`、口徑、等效年化之判斷(`checkSavable`,同步函數)→ `writeStrategy`,其間不得有 `await`.無存檔前重跑者只做這一次比較;有者另於重跑前預查一次(已有較佳者免重跑),覆寫之日誌於預查時印,檔名未變者寫入前之比較不重複印.比較所用之新值:檔名未變者為評估核心之等效年化(同 WS-PF-02 之既有行為),檔名改變者為重跑之值.解讀舊檔之 `unit` 所需之函數尚未載入時,`checkSavable` 回 `null`,由 `withUnitFun` 載入後整段重做(載入不夾在比較與寫入之間).
  - 盤點:`git grep -n "checkSavable(\|writeStrategy(" -- src/estimKeys.mjs`:`writeStrategy` 之呼叫 1 處,其前一個敘述段即 `checkSavable`.
  - 測試:`unit-rejectMessage`〈WS-FW-09〉(重跑期間他寫入者寫入較佳、較差、讀不出、含基礎單位者;同一行程同時求解兩次).
  - 剩餘之間隙:重讀至改名完成之間,另一執行緒或行程恰寫入同名檔者仍可能被覆寫(見下〈已知限制〉).
- 已知限制:同資料夾之他寫入者(例如另一個求解行程)恰於本套件「重讀舊檔 → 比較 → 改名」之間寫同一 `tkid` 時,後寫者覆蓋(WS-FW-09 只縮短此間隙,未以鎖排除);就地覆寫(非原子)之他寫入者正在寫時讀到半份即拒寫(原子寫入之寫者間探測無誤判);策略夾於進入點與建夾檢測之後才換成連結者不再複核;目標策略檔為符號連結者**拒收**寫入:覆寫前讀舊檔照舊跟隨連結(WS-FW-06);需寫入時(新解較佳、口徑不同須覆寫、或連結指向不存在)wsemi `fsWriteTextAtomic` 拒收連結目標,本套件 reject `invalid fdData: must allow writing strategy files`(無 `code`),不取代連結、不經之寫入;不需寫入者照常完成.依據:wsemi 1.9.91 起之行為(1.9.99 之 `src/_fsWriteAtomic.mjs` 第 97 ~ 101 行,`src/_fsData.mjs` 之 `writeStrategy` 以 `chkFsResult` 轉為固定訊息);1.9.90 以前為改名取代該連結.
  - 盤點(寫入):`git grep -n -E "fsWrite|fsCreate|fsDelete|fsClean|fsRename|writeFile|mkdirSync|rmSync|unlink|renameSync|copyFile" -- src`.站點全集(2026-11-30):`src/_fsData.mjs` 之 `fsCreateFolder`(1 處,`chkFsResult`)、`fsWriteTextAtomic`(1 處,`chkFsResult`),其餘命中為匯入列與註解;`src/readStrategies.mjs` 之 `@example` 註解 2 處(文件範例,非執行碼).清空、刪除站點 0;決定寫入目標之路徑 opt 0(寫入目標只有必須參數 `fdData`).`toolg/`(建置腳本,依跨套件標準寫法)與 `g.mjs`(示範腳本,用原生 `fs`,失敗即拋)不在此列.
  - 盤點(讀舊檔與連結):`git grep -n -E "fsReadJson|readStrategyOld|chkRatioOld|chkNotLinkFolder|chkFdData" -- src`.站點全集:覆寫前讀舊檔 1 處(`readStrategyOld`,`checkSavable` 內,預查與寫入前之比較 2 個呼叫點共用);比較舊績效 1 處(`chkRatioOld`);列舉讀取 1 處(`readStrategyListed`,`readStrategies` 內 2 個呼叫點共用;非 json 者照舊略過或 `data` 為 `null`,讀不到者 throw,WS-RS-02);連結檢測:寫入端 `chkFdData`(4 進入點)+ `ensureFdData`、讀取端 `readStrategies` 1 處.
  - 測試:`test/unit-estimKeysWriteFail.test.mjs`(WS-FW-01 ~ 05)、`test/unit-estimKeysRefuse.test.mjs`(WS-FW-06、07;持檔以子行程 `test/tools/holdFileRun.mjs`、掛載點型連結以 `mountvol` 取磁碟區 GUID,二者僅 Windows,他平台略過);共用工具 `test/tools/strategyFs.mjs`.單檔指令:`npx mocha test/unit-estimKeysRefuse.test.mjs --no-parallel --timeout 30000`.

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

## 11. 求解之效能

需求出處:使用端之求解效能調研(Gitea #311):一次 `estimKeys` 內最佳化函數送入之設計變數組多為重複;每次呼叫重建序列提供者而重讀全部序列檔;每次評估皆取求解時間並組日誌摘要;要求求解結果(策略檔、回傳值、日誌)與改前逐位相同.上游規格:`dspec` 〈輸入參數之檢測機制〉§11(決定資料口徑之 opt 給了而無效即拒)、V11(只讀一次、讀取拋錯同無效)、V17(檢測先於副作用)、V19、V20.

- **WS-PF-01 記憶之範圍與鍵**:只在同一次 `estimKeys` 呼叫內(`memoFit` 為該次呼叫之區域變數,呼叫結束即釋放;不跨呼叫、不跨行程),以最佳化函數送入之設計變數組為鍵:須為陣列且各元素皆為 `number`(`typeof`),否則不記憶、照常評估(同既有);鍵為各元素之 `String`(最短可還原之十進位寫法,相異之雙精度值必得相異之字串;`-0` 另記為 `'-0'`)以逗號串接(數字之字串不含逗號,故為單射).評估完成才記(拋錯者不記).
  - 前提:評估核心(`runStrategy` 或 `opt.funRunStrategyCustom`)為策略之決定性函數.同一設計變數組 ⇒ 同一 `strategy`(`conds` 與 `settings` 由設計變數與本次之選項決定)⇒ 同一摘要、適應值、`tkid` 與檔名;檔名為 `md5(coin:interval:tid:級距@下界)` 之函數,`tid` 與下界於同一次呼叫內固定,故同檔名 ⇔ 同 `tkid`.
  - 不保證者:注入之核心帶隨機或依呼叫次數而變者,重複之組不再評估.適應函數假設依序呼叫(w-optimization 之各演算法以 `await` 依序呼叫,不並行).
- **WS-PF-02 重複之組之處置**:每組記 `{ fitness(評估核心之適應值,存檔前重跑不改之), pass(是否滿足入庫三門檻), fp(依評估核心之摘要所得之策略檔路徑), rNew(核心之等效年化), brief(日誌摘要) }`.重複時:①未達門檻 ⇒ 直接回傳 `fitness`(既有流程:不讀寫檔、回傳核心之適應值);②達門檻,且本次已知 `fp` 之值(WS-PF-03)而 `rNew` 不高於之 ⇒ 既有之 `checkSavable(fp)` 必回 `false`(不重跑、不寫檔、回傳核心之適應值),故直接回傳 `fitness`,`useShowLog` 時照記 `可用參數組` 之日誌(序號為本次之 `ifun`,摘要同首次);③其餘(`fp` 之值未知,或 `rNew` 高於已知值)照常評估(含存檔前重跑與寫檔,同既有).`ifun` 照常遞增(日誌序號同既有);重複之組之核心適應值不小於 `fitnessMin`(首次評估時已計入),既有亦不更新最佳解、不記 `更新最佳解`,故不變.
  - 為何逐位相同:直接回傳者只發生在既有流程不寫檔之情形 ⇒ 寫檔次數(與 wsemi 暫存檔名所耗之 `Math.random`)、策略檔、各次回傳之適應值、日誌之行與次序、最佳化函數之亂數序列皆不變;只少呼叫評估核心(與 ② 之讀檔).
  - 可觀察之改變(破壞性):`opt.funRunStrategyCustom` 之呼叫次數由「評估次數」改為「相異設計變數組數 + ③ 之重評次數」;以其計次之既有測試一案改為新規格.
- **WS-PF-03 覆寫前比較之下界(`lbEq`)**:本次呼叫內,`checkSavable` 讀得之舊值(身分〔`tkid`／`name`／`interval`／`keys`〕相同、兩口徑皆可解讀且與本次相同、舊值可解讀者,即其後比較所用之值)記為該檔之值;本次寫入時記寫出之值:解析 `writeStrategy` 回傳之寫出內容取 `summary.rEquivalentCumuProfitOrLossFinalNormYear`(與其後讀檔所得者同;不自記憶體之 `res.summary` 取——`toJSON`、原型或不可列舉之屬性、逐次回不同值之存取器皆使二者不同),以 `chkRatioOld` 檢可解讀,不可解讀即刪除該檔之記錄、其後照常讀檔;皆為指派(不取最大).`checkSavable` 開頭:已知該檔之值且新值不高於之 ⇒ 回 `false`(不讀檔).口徑不同而判可寫者不記(其後若未寫該檔——存檔前重跑換檔名——照常讀檔).
  - 為何等同讀檔:單一寫入者時,所記之值恆為該檔之現值(讀得或寫入者),而同檔名之身分與口徑之判斷結果於同一次呼叫內不變(寫入者以「身分與口徑同本次」推定,前提為評估核心不就地改寫傳入之 `strategy`;改寫其身分或口徑鍵者不在此列,見 `sgud/state/state.md` 之已知缺口),故比較之結果與讀檔相同.同一資料夾另有寫入者(另一求解行程)時:他寫入者只寫入較佳者(同一基礎單位與時間口徑,其比較亦依讀得之舊值,且評估核心與存檔前重跑之等效年化相同)⇒ 檔之值只增不減 ⇒ 所記為下界,新值不高於下界者讀檔後亦必不覆寫.
  - 已知差異(與每次讀檔不同之情形,皆為多寫入者之競態或外部改動):①他寫入者寫入較低之值(存檔前重跑之值低於核心者、口徑不同而覆寫者、既有之「查舊檔 → 比較 → 改名」競態〔WS-FW 之已知限制〕),或刪除、改壞該檔:每次讀檔者讀到現值(可能覆寫,或因讀不出而拒寫),本規則依所記之值判不寫;②他寫入者以雜湊碰撞之 `keys` 寫同檔名:每次讀檔者 throw `hash collision`,本規則免讀時不報;③讀檔之暫時性錯誤(`EBUSY` 等):每次讀檔者 reject,本規則免讀時不會.
- **WS-PF-04 求解時間**:`solve.timeSolved` 於要寫檔時才以 `ott().format('YYYY-MM-DDTHH:mm:ss')` 取得(仍為 `solve` 之末鍵;值為寫檔之當下,既有為該次評估〔存檔前重跑者為重跑〕之當下,相差為同一次評估內之耗時);不寫檔之評估不呼叫 `ott()`.WS-DT-03(取自注入之 `ott`)不變.
- **WS-PF-05 日誌摘要**:`useShowLog` 之日誌摘要(下單金額欄、摘要之各欄與 `dig` 之計算)只在 `useShowLog` 為真值時組成(判斷同日誌之 `if (useShowLog)`);否則不讀摘要中只供日誌之欄位(`rTradeAllMax`、`rDrawdownMax`、`rSharpe`、`rCumuProfitOrLossFinal`、`rEquivalentCumuProfitOrLossFinal`、`uTradeAllMax`).日誌之內容不變.
- **WS-PF-06 預建之序列提供者 `opt.provideData`**:給予時以 `provideData.buildGetTimeSeriesByTimeRange.call(provideData, timeStart, timeEnd)` 取本次時間窗之序列查詢函數,不再由 `fdOhlc`、`fdParam` 建立提供者與讀檔;未給(`null`／`undefined`)同既有.
  - 檢測:`opt.provideData` 與其 `buildGetTimeSeriesByTimeRange` 於檢測時各讀一次,呼叫者即檢測所得之函數(讀取拋錯同無效,V11;`opt` 之讀取依 WS-PF-07);非物件(wsemi `isobj` 為否:陣列、函數、`Map`、原始值皆否;類別實例可)或該鍵非函數 ⇒ throw `invalid opt.provideData: must be an object whose buildGetTimeSeriesByTimeRange returns a function`(不帶值,V19／V20),先於建立 `fdData` 與載入數據(V17);其回傳(`await` 後)非函數 ⇒ throw 同訊息(須呼叫才知,故於建立 `fdData` 之後、求解之前,不寫策略檔);建構函數拋錯原樣上拋.決定回測所讀之序列(資料口徑),給了而無效即拒、不退回自建(dspec §11).`fdOhlc`、`fdParam` 之檢測不變(仍須為非空字串),給 `provideData` 時不讀之.提供者之資料與 `fdOhlc`、`fdParam` 一致且求解期間不變,由呼叫端負責,本套件不檢查.
  - 為何收「提供者」而非「序列查詢函數」:提供者之建構函數於每次呼叫各建一個查詢函數(時間窗由本次之 `timeStart`、`timeEnd` 決定),與既有相同——回測套件之快速評估以查詢函數為鍵快取,每次呼叫一個新函數之語意不變;w-data-tdprovide 依時間窗快取序列,同一提供者之多次呼叫只讀一次檔.收查詢函數則時間窗與 `timeStart`、`timeEnd` 之一致性改由呼叫端負責,且多次呼叫共用同一函數(快取跨呼叫),語意改變.
  - 範圍:`estimPicks` 為列舉指標 key 另建之提供者(`getKeysParam`,只列資料夾、不讀序列檔)不變;`estimPicks`、`estimComps`、`estimFinder` 不讀 `provideData`,經 `opt` 原樣傳遞.
- **WS-PF-07 `opt` 之讀取(每鍵一次)**:一次 `estimKeys` 內 `opt` 之各鍵只讀取一次(跨套件規格〈輸入參數之檢測機制〉V11):本函數讀鍵一律經 `buildOptReader(opt).read`(讀得之值快取,各鍵只呼叫一次;值為 `undefined` 時回預設,同 lodash `get`,繼承之鍵照常讀到),傳給最佳化函數者以 `rest()` 組成——鍵、順序(含 `Symbol` 鍵)同 `{ ...opt }`(自有且可列舉),已讀取之鍵取讀得之值而不再讀取.`opt` 為 `null` 時視為無任何鍵(同既有).`estimFinder`／`estimPicks` 讀自用之鍵後仍把同一 `opt` 轉傳下層,下層之 `rest()` 讀其未讀過之鍵(各函數之呼叫內仍為一次).
- 盤點:①`git grep -n -E "memoFit|lbEq|keyOfXs|timeSolved|resBrief|provideData|ProvideData" -- src`.站點全集(2026-12-06):`src/estimPicks.mjs` 之 3 行為其列舉指標 key 另建之提供者(同名變數,不在本規則);其餘皆在 `src/estimKeys.mjs`——記憶:宣告、查詢、記錄各 1 處;下界:宣告 1 處、`checkSavable` 開頭之判斷 1 處、讀得舊值時記 1 處、寫入後記與刪各 1 處、重複之組之判斷 1 處;`timeSolved` 寫檔前 1 處;日誌摘要組成 1 處、使用 3 處(`更新最佳解`、`可用參數組`、記憶);`provideData`:檢測 1 處、取用 1 處、回傳之檢測 1 處.②`git grep -o -h -E "readOpt\('[A-Za-z]+'" -- src/estimKeys.mjs`:17 筆、各鍵 1 筆(`provideData` 者在 `parseProvideData` 內).③`git grep -n -E "get\(opt,|^[^/*]*\.\.\.opt\b" -- src/estimKeys.mjs` 須無命中(程式行不得繞過讀取器讀或攤平 `opt`).
- 測試:`unit-estimKeysPerf`(全部)、`unit-estimKeys`〈注入後求解全程改用自訂函數…〉(改 1 案);逐位相同另以 `test/tools/abSolve.mjs` 對拍(見 §2 該列).變異(鏡像根,2026-12-06):提出端 39 項皆被殺;本套件另驗 25 項(含自植),殺 23 項,等價 2 項——「下界於寫入前即記」(寫入失敗即整次呼叫 reject,下界表隨呼叫消失;最佳化函數不接例外)、「讀取器不快取」(各鍵之 `read` 只呼叫一次,`rest()` 取快取);提出端另列之等價者:鍵為 `null` 時亦記(查詢端不以 `null` 查)、只判 `provideData === null`(`read` 已把 `undefined` 轉為預設之 `null`).下界取寫出內容(WS-PF-03)另驗 8 項皆殺:改回自 `res` 取值、解析錯欄 2 種、解析錯層、以另一次 `JSON.stringify` 取值、不可解讀時不刪、不做可解讀檢查、寫入後一律只刪.
- 破壞性變更(2026-12-06):①自訂核心之呼叫次數(WS-PF-02);②`solve.timeSolved` 之取得時點(WS-PF-04);③`ott()` 之呼叫次數由每次評估改為每次寫檔;④`useShowLog` 非真值時不讀摘要中只供日誌之欄位(WS-PF-05);⑤多寫入者之競態下與每次讀檔之差異(WS-PF-03).見 README〈Breaking changes〉.`opt` 之存取器由讀取兩次改為一次(WS-PF-07),對一般物件之 `opt` 無差.

## 12. 可重現之隨機取值(`opt.random`)

> 動機:策略之求解為隨機搜尋,原只能以模組攔截換掉 `Math.random` 等來源才得重現.`estimFinder`、`estimComps` 收產生函數(與 `w-optimization` 之 `opt.random` 同名同契約)後,同一輸入與同一序列之結果逐位相同,可供套件修改前後之決定性對拍與上層套件之種子.

- **WS-RD-01 檢測**:`estimFinder`、`estimComps` 於各自之呼叫內讀 `opt.random` 一次(`get(opt, 'random', null)`),以 `src/_random.mjs` 之 `chkRandom` 檢測:`undefined`／`null` 為未給;函數原樣使用(回傳值不檢,同 `w-optimization`);其他(含 `false`、`0`、`''`、`NaN`、包裝物件、`Symbol`)即 throw `invalid opt.random: must be a function`(不帶值,V19／V20),位置在 `chkFdData` 之後、任何取值、建立 `fdData` 與載入數據之前(V17).`estimPicks`、`estimKeys` 不讀 `random`:經 `opt` 原樣轉傳,`estimKeys` 以 `rest()` 交給最佳化函數(WS-PF-07),其檢測由 `w-optimization` 之入口為之.**已知限制(不修)**:`get(opt, 'random', null)` 讀得到繼承、不可列舉與存取器之屬性,而 `estimKeys` 之 `rest()` 只轉傳自有可列舉之鍵(與 `opt` 其餘各鍵同),故 `opt.random` 為繼承或不可列舉者時,選多空、選組成與挑 key 用它而最佳化函數收不到(實測:自有可列舉 112 次、繼承與不可列舉各 3 次,即只有挑 key 之 3 次);存取器各層各讀一次(`estimComps` 與 `estimKeys` 共 2 次).`random` 須給為 `opt` 之自有可列舉資料屬性(JSDoc 與 README 已載).
- **WS-RD-02 取值之次序與公式(給了 `random`)**:①`estimFinder` 未給 `opt.mode` 時之方向為 `random() < 0.5 ? 'long' : 'short'`;②未給 `opt.comps` 時之組成為 `compsAll[randIntOf(random, 0, compsAll.length − 1)]`;③`estimComps` 依一般、指數、成交量類之序,各類以 `randIntsNdpOf(random, 0, 候選數 − 1, 個數)` 不重複取樣(部分 Fisher–Yates:第 i 步與第 `i + randIntOf(random, 0, m − 1 − i)` 個互換,取前 `min(個數, m)` 個,順序即挑出之序);④同一函數經 `opt` 交給最佳化函數.`randIntOf(random, lo, hi)` 之式同 `w-optimization` 之 `randInt`(`floor(random() * (hi − lo + 1) + lo)`,大於 `hi` 時鉗制至 `hi`),**`lo === hi`(只有一個候選)時不呼叫 `random`**(各類只有一個 key、Fisher–Yates 之末步),故把挑選壓成唯一之呼叫端不耗用序列.**此處與 `w-optimization` 之 `randInt`(一律取值)差一處**,已裁定(2026-12-06)照此:改為一律取值則上層把挑選壓成唯一之決定性夾具,其最佳化函數所收之序列與產出隨之改變.給了 `random` 時,上述各處不呼叫 `Math.random`、lodash `sample`、wsemi `randomIntsNdpRange`.另 `n`(各類挑 key 之個數)大於 4294967295 時,未給之 wsemi `randomIntsNdpRange` 視為未給而取 1 個,`randIntsNdpOf` 取 `min(n, 候選數)`(僅荒謬之 `comps` 才觸及,合法輸入無差).
  - 自寫之理由:已依賴之 wsemi 無收產生函數之不重複抽樣(`randomIntsNdpRange` 經 lodash 之 `sampleSize`,其於載入時即捕捉 `Math.random`;`pseudoRandomIntsNdpRange` 收種子而非函數),`w-optimization` 之同功能為其內部檔、不對外;wsemi 日後提供收產生函數之不重複抽樣時改用之.
- **WS-RD-03 未給時同既有**:未給 `random` 時之程式路徑、取值來源與次序不變(`Math.random`、lodash `sample`、wsemi `randomIntsNdpRange`;最佳化函數用其預設).寫策略檔之暫存檔名(wsemi `fsWriteTextAtomic`)每次寫入耗用一次 `Math.random`,給不給 `random` 皆然.
- **WS-RD-04 可重現之範圍**:同一輸入(數據、`opt`、既有之策略檔)與同一 `random` 序列之策略檔(檔名與內容)逐位相同,`solve.timeSolved`、`summary.timeTest`(當下時刻)除外;暫存檔名之 `Math.random` 不影響之.
- 盤點:`git grep -n --untracked -E "Math\.random\(|sample\(|randomIntsNdpRange\(|chkRandom\(|randIntOf\(|randIntsNdpOf\(|random\(\)" -- src | grep -vE ":[0-9]+:\s*(//|\*|/\*\*)"`(`--untracked` 使尚未入版控之新檔亦在內;後一段去掉註解行),實跑得 9 行,站點全集:`src/estimFinder.mjs` 5 處(讀取與檢測、方向給與未給各 1、組成給與未給各 1)、`src/estimComps.mjs` 2 處(讀取與檢測、挑 key 之二擇一)、`src/_random.mjs` 2 處(`randIntOf` 之取值、`randIntsNdpOf` 之逐步取值).新增取用隨機值之處須同時有給 `random` 之分支.
- 測試:`unit-estimFinderRandom`(全部);未給時逐位不變另以 `test/tools/abSolve.mjs` 之舊新對拍驗證(預設情境,`Math.random` 之耗用次數亦須相同;見 §2 該列).變異:`node test/tools/mutRandom.mjs <鏡像根>`(鏡像根在套件根之下、不存在或為空;R01 ~ R18 與 S1 ~ S22 共 40 項,錨點寫死於該檔,改動 `src/_random.mjs`、`estimFinder.mjs`、`estimComps.mjs` 之相關行後須全部重跑;S13〔未給時組成改經 `randIntOf(Math.random, 0, 17)`〕為等價變異:lodash `sample` 與其同式、同取值次數,1,000,000 次對拍結果與取值次數差異皆 0;離開碼 0＝除 S13 外皆殺且鏡像根已還原);結果見 `sgud/state/state.md`.
- 破壞性變更:給了 `opt.random` 者,方向、組成與挑 key 改經它(見 README〈Breaking changes〉);給了而非函數者改於入口即拒(訊息相同;原為最佳化函數以字串 reject 且已建立 `fdData`,現為 `Error` 且不建立 `fdData`).

## 13. 讀不到不等於沒有

> 動機:wsemi 之 `fsIsFolder`、`fsIsFile` 對任何狀態錯誤皆回 `false`,`fsReadJson` 之失敗若一律取預設值,則權限不足、被他行程占用、開檔數過多等暫時讀不到之情形與「不存在」分不出.以 `readStrategies` 之清單重建他處策略者,會把讀不到之部分當成沒有而一併覆寫掉.固定訊息為 `failed to read the strategy folder`(不帶路徑),系統有提供錯誤碼時在 `err.code`.

- **WS-RS-01 策略夾之狀態**:`readStrategies` 以 `isFolderToList`(`src/_fsData.mjs`,內以 wsemi `fsGetEntryKind` 取種類)判定 `fd`:讀不到狀態者 throw 固定訊息,不回空陣列;不存在(`CODES_ABSENT` 之四種錯誤碼,與 WS-FW-07 同一常數、同一函數 `kindSelf`;含循環連結之 `ELOOP` 與過長而不可能存在之 `ENAMETOOLONG`)、檔案、懸空連結、無效路徑(非字串、空字串、含 NUL)照舊印出並回空陣列.印出之文字經 `textOf` 轉換,任何型別之 `fd`(含 Symbol、無原型物件、`toString` 拋錯者)皆不拋錯.種類為連結者另由 `chkNotLinkFolder` 查所指之狀態:所指不存在(錯誤碼見 WS-FW-07)為懸空,其餘讀不到者同樣 throw;其間變為可讀而所指為資料夾者依 WS-FW-07 拒收.
- **WS-RS-02 策略檔之內容**:`readStrategies` 之兩處讀檔(內容解析、`opt.readContent`)一律經 `readStrategyListed`:`ENOENT`(列舉後被刪除)與非合法 json 者為 `null`,由呼叫處照舊略過或令 `data` 為 `null`;其餘讀取失敗 throw 固定訊息.
  - 為何改為拋出(呼叫端之查明):本套件 `src/` 內無任何函數以 `readStrategies` 之清單決定寫入或刪除(`estimKeys` 覆寫前以 `readStrategyOld` 直接讀目標檔,WS-FW-06;本套件無清理策略檔之流程),`readStrategies` 只對外匯出;而下游之雙因子普測先以其清單(`readContent: true`,`data` 為 `null` 者濾除)組出全部組合,再清空輸出夾並只寫回清單內之組合,故少列一檔即遺失該因子之全部組合,屬「以清單決定覆寫」.只供顯示者共用同一函數,亦得此錯誤,稍後再呼叫即可.
  - 不重試:讀不到即 throw,由呼叫端決定何時再呼叫.實測另一行程以暫存檔改名反覆覆寫同一策略檔時,讀取端 6,600 次讀取 0 次失敗,故不因同時求解而常態失敗.
- **WS-RS-03 站點全集與判準**:盤點指令 `git grep -n --untracked -E "fsIsFolder\(|fsIsFile\(|fsExists\(|fsGetEntryKind\(|fsReadJson\(|fsTreeFolder\(|(stat|lstat|readdir|readFile|exists)Sync\(" -- src`(扣除註解行).

  | 站點 | 讀不到時 | 判準 |
  |---|---|---|
  | `_fsData.mjs` `kindSelf` 之 `fsGetEntryKind`(`isFolderToList` 與 `chkNotLinkFolder` 共用) | throw 固定訊息;`CODES_ABSENT` 為不存在,回 `'none'` | 已套(WS-RS-01、WS-FW-07) |
  | `_fsData.mjs` `readStrategyListed` 之 `fsReadJson` | throw 固定訊息 | 已套(WS-RS-02) |
  | `_fsData.mjs` `readStrategyOld` 之 `fsReadJson` | reject,不覆寫 | 已套(WS-FW-06) |
  | `_fsData.mjs` `isDirFollow` 之 `statSync` | throw 固定訊息;`ENOENT`、`ENOTDIR`、`ELOOP`、`ENAMETOOLONG` 為不存在,回 `false` | 已套(WS-FW-07) |
  | `_fsData.mjs` `ensureFdData` 之 `fsIsFolder` 2 處 | 第 1 處為否者接 `chkNotLinkFolder`(讀不到即 throw,先於建夾);第 2 處只在建夾回報失敗後查他行程是否已建成,讀不到者照報建夾失敗 | 刻意不改:不刪除、不覆寫任何項目,亦不報為連結 |
  | `_fsData.mjs` `listStrategyItems` 之 `fsTreeFolder` | throw 固定訊息;第 1 層之子項不會少列,狀態讀不到之子資料夾會列為檔案 | 已套(WS-RS-04);子項之種類由 wsemi 判定,刻意不改 |

  - 寫入端之實跑(`unit-estimKeysRefuse`〈寫入端之實跑〉):已有較佳策略檔時求解出較差者與較佳者各一,對策略夾與其下各檔之 `lstatSync`、`statSync`、`readFileSync` 逐次注入 `EPERM`、`EMFILE`(24 案):較差者一律不覆寫,較佳者為成功取代或 reject 且舊檔逐位元組不變,皆不留暫存檔.
- **WS-RS-04 列舉失敗之訊息**:`readStrategies` 之列舉一律經 `listStrategyItems`(`src/_fsData.mjs`),wsemi `fsTreeFolder` 所拋之任何錯誤(無列舉權限;判定為資料夾之後才變為讀不到或被移除)皆改為同一固定訊息,原錯誤有系統錯誤碼者保留於 `err.code`(wsemi 之狀態檢查只回固定字串而無碼者,`err.code` 不設).使用端以一句訊息即可分辨「讀不到」與參數錯誤;連結檢測(`chkNotLinkFolder`)於本身之狀態讀不到時亦為同一訊息(WS-FW-07).
- 測試:`test/unit-readStrategies.test.mjs`〈讀不到時throw, 不當成沒有〉21 案(`fd` 狀態、列舉與檔案內容各以 `EPERM`、`EBUSY`、`EMFILE`;`fd` 之 `lstat` 逐次失敗,與只有 `lstat` 失敗者〔實體資料夾與連結〕;列舉之前該夾被移除;連結所指讀不到;他行程真實獨占;不讀內容者不受影響;`ENOENT` 與不存在、過長、檔案、懸空連結、含 NUL、非字串之對照;系統未提供錯誤碼者不含 `code` 欄;無效之 `fd` 不論型別皆不拋錯).注入一律斷言命中次數(`test/tools/strategyFs.mjs` 之 `failAt`).單檔指令:`npx mocha test/unit-readStrategies.test.mjs --no-parallel --timeout 30000`.
- 破壞性變更:見 README〈Breaking changes〉.
