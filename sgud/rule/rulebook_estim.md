# 規則帳本:estimKeys 之選項

本檔為 `rulebook.md` 之分冊(2026-12-26 起,只搬移),總說明與〈分冊索引〉見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依〈分冊索引〉找到所在之檔.

## 1. 研究用本金與基礎單位(`opt.uIni`、`opt.unit`)

需求出處:使用端(Gitea #175).上游規格:`dspec` 〈輸入參數之檢測機制〉K4(檢測之值即使用之值)、K7(數字類收數字字串)、V19(訊息格式)、V20(不回顯輸入值).

- **WS-BU-01 `opt.uIni`**:`estimKeys` 之 `opt.uIni` 寫入策略之 `settings.uIni`;未給(`null`／`undefined`)為 1000(既有行為);給予者須為有效正數(以 wsemi `isenum(v, { gt: 0 })` 判定:數字或數字字串,正有限),通過即以 `cdbl` 轉為數值後落地(K4、K7);無效(含 `0`、負數、`NaN`、`Infinity`、`'0x10'`、`''`、布林、陣列、物件、包裝物件、BigInt)即 throw `invalid opt.uIni: must be a positive number`(不帶值,V19／V20),於建立 `fdData` 與載入數據之前.
  - 盤點:`git grep -n "uIni" src/estimKeys.mjs`.站點全集:選項解析 1 處(已套)、`strategy.settings.uIni` 1 處(已套);`src/calcFitness.mjs` 讀 `settings.uIni` 但與本金之絕對值無關(WS-BU-04).
  - 測試:`unit-estimKeysBaseUnit`〈S1〉〈S4〉〈S5〉〈K4〉〈S7〉.
- **WS-BU-02 `opt.unit` 之檢測、轉型與落地**:`opt.unit = { rule, buffer, units }`(介面同 `w-trade-backtest` ≥ 1.1.40 之 `settings.unit`).`null`／`undefined` 視為未給;非一般物件 throw `invalid opt.unit: must be an object`.給予時先 `cloneDeep` 取一次各欄之值(其後檢測與轉換皆用此副本,檢測之值即使用之值),再以 `buildBaseUnitNotional(unit, 'opt.unit')` 檢測(與回測各路徑檢測 `settings.unit` 者同一函數;其訊息以 `invalid opt.unit` 起頭、不帶值;**不另加型別限制**);通過後以其回傳之轉型後選項 `bu.unit`(`rule.stepSize`／`minQty`／`minNotional`、`buffer`、`units` 皆為數值,`buffer`、`units` 為 `null` 或未給者已補 0.1 與 1,不寫入 `null`)覆蓋副本之對應欄位(`Object.assign(unit.rule, bu.unit.rule)`、`unit.buffer`、`unit.units`;**本套件不另自行轉換**);交易規則之其他欄(查得時刻、來源等)與 `unit` 之其他欄原樣保留(只覆蓋該五值,不以回傳物件整個取代);寫入策略之 `settings.unit`(鍵序:既有五鍵 `uIni, uTrade, rTakeProfit, rStopLoss, rFee` 後接 `unit`;**每個策略各一份副本**,為一般物件;不改呼叫端物件).`settings.uTrade` 維持 1(鍵與鍵序不變,給 `unit` 時回測不讀).評估(`runStrategy`、`funRunStrategyCustom`、存檔前重跑)皆以此 `settings`,不另傳參數;自訂評估核心須依 `strategy.settings.unit` 計每單名義.未給時 `settings` 與既有逐位相同.
  - **落地之 `unit` 取自回測套件之回傳**(2026-11-19 起;回測套件 ≥ 1.1.43 之 `buildBaseUnitNotional` 回傳 `unit`):不偏離回測套件之解析、檢測之值即使用之值(K4);結果與先前(本套件以 `cdbl`、`cint` 自行轉換)逐位相同.測試〈U1〉以子行程把 `buildBaseUnitNotional` 換成「檢測同真實、回傳之 `unit` 為另一組值」之替身,斷言落地者為替身之回傳(記錄欄與鍵序不變);〈K4〉以多種寫法斷言轉換前後 `key` 相同、重放相同(續留).
  - 盤點:`git grep -n -E "runStrategy\(|funRunStrategyCustom\(|funRunStrategyCustomBeforeSave\(" src/estimKeys.mjs`.站點全集:評估 4 處(官方 2、自訂 2),皆傳入同一 `strategy` 物件(已套);`genStrategyFileName(..., strategy.settings, ...)` 2 處(檔名不讀 `settings`,WS-BU-05).
  - 測試:`unit-estimKeysBaseUnit`〈S1〉〈K4〉〈S2〉〈S4〉〈S5〉〈S7〉〈S8〉.
- **WS-BU-03 單一策略不設持倉門檻**:最大持倉名義(`summary.uTradeAllMax`;給 `unit` 時為實際名義)是否超過 `uIni` 不檢、不剔除、不中止,只隨摘要落地;入庫條件與適應函數不因 `uIni` 或 `unit` 而變;自訂評估核心之摘要契約(四欄)不變;回傳之鍵不變.持倉組合是否超過本金由挑選端判定.
  - 為何:入庫資格不得隨幣價與標的而異;求解本不以持倉與本金比較.
  - 測試:`unit-estimKeysBaseUnit`〈S3〉.
- **WS-BU-04 適應函數與入庫門檻不含本金之絕對值**:`calcFitness` 之勝率、等效年化與「損益正負」(`uEquityFinal − uIni ≤ 0`)皆與本金大小無關;入庫三門檻(交易次數、勝率、等效年化)亦同(程式未改).
  - 測試:`unit-estimKeysBaseUnit`〈S3〉(同一策略以 `uIni` 1 與 10000 重放之適應值相同);`unit-calcFitness`(既有).
- **WS-BU-05 檔名不變**:`genStrategyFileName` 只依幣種、週期、`tid`(方向與指標組成)與交易次數級距;`settings`(含 `uIni` 與 `unit`)不參與;`unit` 只改每單名義、不改進場與交易次數 ⇒ 同一策略之檔名不變.
  - 測試:`unit-estimKeysBaseUnit`〈S6〉;`unit-genStrategyFileName`(既有).
- **WS-BU-06 靜態匯入**(2026-12-29 起;原為給 `opt.unit` 或解讀舊檔時才動態載入):`buildBaseUnitNotional` 於 `src/estimKeys.mjs` 檔頭匯入.相依之下限(`package.json` 之 `w-trade-backtest`)已含該檔,不留舊版容忍分支;裝到不含該檔之舊版者於載入本套件時即失敗(`ERR_MODULE_NOT_FOUND`),不延到求解途中.同式之相依檔:`src/barTime.mjs`(WS-TB-01).
  - 盤點:`git grep -n -E "import\(" -- src` 須為 0 筆(無動態載入);`git grep -n "^import buildBaseUnitNotional" -- src` 為 1 筆.
  - 測試:`unit-estimKeysBaseUnit`〈S9〉(子行程以 `test/tools/noBaseUnitHook.mjs` 模擬缺檔,需 Node ≥ 20.6 或 18.19).
- **WS-BU-07 日誌**:`useShowLog` 之日誌中,未給 `unit` 時「每次下單金額」為 `uTrade`(逐位不變);給 `unit` 時各單名義依基礎單位而異、不讀 `uTrade`,該欄改為「最大持倉名義(基礎單位)」,值為摘要之 `uTradeAllMax`(摘要缺此欄時為空字串);不再印寫死之 1.
  - 測試:`unit-estimKeysBaseUnit`〈L1〉.
- **WS-BU-08 新舊口徑混存**:同 tkid 之覆寫前(`checkSavable`,預查與寫入前之比較同),既有策略檔之 `settings.unit` 與本次不同——一方有一方無,或 `buildBaseUnitNotional(...).key`(轉型後之交易規則三欄、緩衝、單位數)不同(既有者**無法解析**不屬「不同」,依 WS-FW-06 拒寫)——⇒ **不以等效年化比較**,以本次口徑覆寫,並於 `useShowLog` 為 `true` 時記一行警告 `警告: 既有策略與本次之基礎單位口徑不同, 以本次口徑覆寫(不比較等效年化)`(第二引數僅帶檔名,不帶 `unit` 之值);查得時刻與來源等記錄欄不計,數字字串與數字之同值視為相同;口徑相同者照舊以等效年化比較;`uIni` 不屬口徑.
  - 盤點:`git grep -n "checkSavable(" src/estimKeys.mjs`.站點全集:定義 1 處、呼叫 2 處(存檔前重跑之前之預查、寫入前之比較),同一函數故皆已套.
  - 測試:`unit-estimKeysBaseUnit`〈M1〉(含鑑別前提:既有之等效年化高於本次,無本規則時不覆寫).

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
- **WS-KN-03 key 不得含 `tid` 之分隔字串**(2026-12-29):`tid` 以 `cont.dlmSeps`(` ║ `)串接方向與各 key,含之者讀回時被切成數段而無法還原.`estimKeys` 於入口(`keys` 為非空陣列之檢測之後,先於 `fdData` 與選項之檢測、載入數據)檢查各字串元素:分隔字串於「key 接上分隔字串」中之首次出現須恰在 key 之末端(故 key 本身含之者、與以 ` ║` 結尾而與其後之分隔字串相連者皆拒),否則 throw `invalid keys: must not contain the separator ' ║ '`(固定訊息,V19／V20).只含 `║` 而前後無空白者、含前後空白者照常(由 WS-RS-05 原樣還原).非字串之元素不在此首次出現之檢查之列(同既有).含剔除與縮寫後才出現者:另以實際產生之 `tid`(`genTid`)判定,依分隔字串切開後須恰為 `[mode, 各 key 各自剔除與縮寫者]`,否則 throw 同一訊息.
  - 為何比各段而不只比段數:`name` 為 `btc` 時,`['a ║btc_', K]` 剔除後切得之段數恰與 key 數相符,而切在錯誤之位置(第 2 段為 `a`、第 3 段以 `║ ` 起頭),只比段數者放行而讀回之 `ps` 錯誤.單獨或位於末段之 `'a ║btc_'` 可還原,照常接受.
  - 不含 `║` 之 key 不受影響,惟 `name` 或 `interval` 以空白開頭者除外:剔除之樣式(如 ` btc_`)可吃掉分隔字串尾端之空白而使 `tid` 無法還原,同樣拒絕.
  - 盤點:`git grep -n "dlmSeps\|dlmPkgs" -- src`:定義各 1 處;串接 `genTid`、`genSid` 各 1 處;切開 `readStrategies` 3 處(WS-RS-05);本檢測 2 處(各 key 本身、實際之 `tid`;各 2 行).
  - 測試:`unit-rejectMessage`〈WS-KN-03〉4 案(key 本身含之;剔除與縮寫後才出現者〔段數不符 7 種、段數相符而切錯 1 種〕;二者之對照).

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

## 14. 求解之範圍(方向、期間、組成、過濾函數)

> 動機:這些選項決定求解所用之資料與欄位.給錯而靜默改用隨機值或預設時,呼叫端得到之策略看似正常,實際不是其所要之方向或期間(跨套件規格〈輸入參數之檢測機制〉§11:決定資料口徑者,給了而無效即拒).

- **WS-RG-01 `estimFinder` 之 `opt.mode`、`opt.timeStart`、`opt.timeEnd`、`opt.comps`**:只有 `undefined` 與 `null` 為未給(取隨機值或預設);給了者(含空字串)原樣交由 `estimComps` 檢測,無效即以其固定訊息 throw,先於建立 `fdData` 與載入數據.非空字串而格式不合之起訖時間由 `estimKeys` 檢測(WS-OP-02),亦先於建立 `fdData`.
- **WS-RG-02 `comps` 之三段**:以逗號切開後須**恰為三段**(空段亦計,不略過;不經會剔除空段之 wsemi `sep`),各段須為 0 以上之安全整數(wsemi `iseint(v, { min: 0 })`,前後空白由它與 `Number` 不計),檢測過之值即所用之值;不合者 throw `invalid comps: must be a string 'a,b,c' of three counts`.個數超過該類之 key 數時取該類全部(18 種預設組成亦可能超過,故不拒絕):`estimComps` 先取 `min(個數, 該類 key 數)` 才交給取樣函數,因 wsemi `randomIntsNdpRange` 之個數另有上限(4294967295,超過者視為未給而只取 1 個).
- **WS-RG-03 `estimPicks` 之 `opt.funFilterKeysNorm`、`opt.funFilterKeysIndex`、`opt.funFilterKeysVolumn`**:給了而非函數即 throw `invalid opt.<鍵>: must be a function`,先於列舉指標 key;`undefined` 與 `null` 為不過濾.
- 盤點:`git grep -n -E "isGiven\(|readFilter\(|iseint\(" -- src`:`estimFinder` 之 `isGiven` 為宣告以外之 4 處,`estimPicks` 之 `readFilter` 為 3 處,`estimComps` 之 `iseint` 為 1 處;另以 `git grep -n -E "isestr\(use" -- src` 確認為 0 筆(以型別不符當成未給之寫法).
- 測試:`unit-estimFinder`〈範圍選項給了而無效即拒絕…〉(5 案)、`unit-estimComps`(2 案)、`unit-estimPicks`(1 案).

## 15. 自訂函數、起訖時間之格式與文件所舉之鍵

> 上游規格:`dspec` 〈輸入參數之檢測機制〉V11(只讀一次)、V17(檢測先於副作用)、V19、V20,§11(決定資料口徑者給了而無效即拒).

- **WS-OP-01 自訂評估核心與存檔前重跑函數**(2026-12-31):`opt.funRunStrategyCustom`、`opt.funRunStrategyCustomBeforeSave` 以 `undefined`、`null` 為未給(採官方 `runStrategy`);給了而非函數即 throw `invalid opt.<名稱>: must be a function`(不帶值),先於建立 `fdData` 與載入數據.後者不論 `opt.useRunStrategyBeforeSave` 為何皆檢測.檢測與使用取同一次讀得之值(`readFun` 經 WS-PF-07 之讀取器).
  - 為何拒絕而非改用官方回測:評估核心決定求解之結果,給錯而靜默改用時,策略檔看似正常而非呼叫端所要之核心所得.
  - 盤點(收函數之選項與參數):`git grep -n "isfun(\|readFun(" -- src`.站點全集:`estimKeys` 之二鍵(本條)、`opt.provideData.buildGetTimeSeriesByTimeRange` 與其回傳(WS-PF-06)、`estimPicks` 之 `funPickKeys` 與三個過濾函數(WS-RG-03)、`opt.random`(WS-RD-01),皆已檢測.原樣交給最佳化函數之 `funGetBetter`、`funGenerationBefore`、`funGenerationAfter`、`funEndLoop` 由 `w-optimization` 檢測並拒絕(於建立 `fdData` 之後),本套件不使用其值,不另檢.未檢測者:位置參數 `ott`(給了而非函數時於回測或寫檔時拋 `TypeError`;未改).
  - 測試:`unit-estimKeysGuard`〈WS-OP-01〉.
- **WS-OP-02 起訖時間之格式**(2026-12-31):自建序列提供者時(未給 `opt.provideData`),`timeStart`、`timeEnd` 於建立 `fdData` 與載入數據之前以 wsemi `istime` 檢測,不合者 throw `invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss`(`timeEnd` 同式),先報 `timeStart`.判準與訊息同 `w-data-tdprovide`(其以同一 `istime` 判定,無匯出之判定函數);其升版時以測試核對兩者對同一批輸入之收拒與訊息仍相同.給 `opt.provideData` 者不檢,原樣交給該提供者(WS-PF-06).
  - 盤點:`git grep -n "istime(" -- src` 為 1 筆;四個進入點皆經 `estimKeys`.
  - 測試:`unit-estimKeysGuard`〈WS-OP-02〉(與 `w-data-tdprovide` 逐一比對收拒與訊息;給 `opt.provideData` 者不檢;三個上層進入點).
- **WS-OP-03 文件所舉之專屬超參數須為演算法所宣告者**(2026-12-31):`estimKeys` 之 JSDoc 所舉各演算法之鍵,須為 `w-optimization` 對應函數所宣告之選項鍵;隨代數變化之參數為 `…Start`、`…End`、`…Dynamic` 三鍵,不可寫成每代現值之名稱(如 `deF`、`hsHMCR`,只出現於 `funGenerationBefore` 所收之 `params`):未宣告之鍵被忽略而沒有訊息.
  - 測試:`unit-estimKeysGuard`〈WS-OP-03〉(自 JSDoc 該列取出所舉之鍵,逐一給不同值,驗 `funGenerationBefore` 所收之現值隨之改變).
