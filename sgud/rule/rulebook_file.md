# 規則帳本:列舉、寫檔與讀取狀態

本檔為 `rulebook.md` 之分冊(2026-12-26 起,只搬移),總說明與〈分冊索引〉見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依〈分冊索引〉找到所在之檔.

## 8. 列舉層數(呼叫 wsemi 列舉函數須明給層數,不依賴預設)

- **WS-FL-01**:`fsTreeFolder`、`fsTreeFolderWithHash`、`fsGetFilesInFolder`、`fsGetFilesWithHashInFolder`、`fsGetFoldersInFolder`(含各 `*Core`)之第 2 參數為 `opt` 物件;wsemi 1.9.80 起 `opt.levelLimit` 為有效正整數才限層,**未給即窮舉全部層級**(舊版預設 1 層),第 2 參數給了而非物件(如舊寫法之數字)拋 `invalid opt: must be an object`.本套件之呼叫點須明給 `{ levelLimit: n }`,不省略第 2 參數;`package.json` 之 `wsemi` 下限為 `^1.9.80`.
  - 語意:`readStrategies(fd, opt)` 只列舉 `fd` 第 1 層之檔案,子資料夾與其內檔案不列入(其 JSDoc 與測試規格同).
  - 盤點指令:`git grep -nE "\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(" -- . ':!dist' ':!docs'`;站點全集 1 處:`src/_fsData.mjs` 之 `listStrategyItems`(供 `readStrategies`)為 `{ levelLimit: 1 }`,已套;省略或數字為未套.
  - 測試:`test/unit-readStrategies.test.mjs`〈僅列第1層, 子資料夾與其內檔案皆不列入〉(第 1 層放策略 `aa`、子資料夾放策略 `bb`,斷言只回 1 筆且為 `aa`).變異(鏡像根,2026-11-26):省略第 2 參數、`{}`、`{ levelLimit: 2 }` 皆只使該案轉紅;舊寫法數字 `1` 使 27 案轉紅(拋 `invalid opt`);對照全綠.

## 9. 策略資料夾之建立、策略檔寫入與讀舊檔(失敗不靜默)

需求出處:使用端(寫檔不檢查 wsemi 回傳,寫入失敗靜默而使用端照常寫後續檔;同一輪裁定:舊策略檔讀不出不得覆寫、不以目錄連結作策略夾).上游規格:`dspec` 〈輸入參數之檢測機制〉§11〈寫入或刪除目標之路徑 opt 比照〉(本套件之寫入目標為必須參數 `fdData`,給了而無效即拒)、V19、V20;專案原則 3(無法判讀時取最嚴之解讀:拒存).建夾、寫檔與讀舊檔之單一擁有者為 `src/_fsData.mjs`(內部用).

- **WS-FW-01 `fdData` 之檢測**:`estimKeys`、`estimPicks`、`estimComps`、`estimFinder` 於入口以 `chkFdData` 檢測:非字串或空字串 throw `invalid fdData: must be a non-empty string`(WS-FW-08);含 NUL 字元者 throw `invalid fdData: must not contain a NUL character`(不帶值);指向資料夾之連結依 WS-FW-07;皆先於讀取選項、呼叫回呼、載入數據與寫入.
- **WS-FW-02 建立 `fdData`**:`ensureFdData` 於 `path.resolve(fdData)`(同寫檔位置)不是實體資料夾時以 wsemi `fsCreateFolder` 建立,結果以 `chkFsResult` 檢查,失敗即 reject `invalid fdData: must allow creating the folder`(固定訊息;系統錯誤碼在 `err.code`),於載入數據之前.建夾回報失敗但已是實體資料夾者(他行程同時建立)不算失敗;指向已不存在資料夾之連結、檔案屬建夾失敗.
  - 相對路徑於呼叫當時定案(2027-01-01):`estimKeys` 於 `chkFdData` 之後、任何等待之前以 `path.resolve` 轉成絕對路徑,其後之讀舊檔、比較、寫檔皆用之;`estimPicks` 因過濾函數可為非同步,同法轉 `fdData`、`fdOhlc`、`fdParam` 後才交給 `estimKeys`.`estimFinder`、`estimComps` 於同一段同步程式內即呼叫下層,不另轉.檢測在前:`path.resolve('')` 即工作目錄.`fdOhlc`、`fdParam` 之讀取由 `w-data-tdprovide` 於建立提供者時自行轉絕對路徑.
  - 含 `..` 者以 `path.resolve` 先行消去,與原寫檔處相同(各平台一致);連結之後之 `..` 不以連結目標解讀.
  - 盤點:`git grep --untracked -nE "path\.resolve\(" -- src` 命中 8 處(2027-01-01):`_fsData.mjs` 2(檢測與建夾)、`estimKeys.mjs` 3(入口 1,寫檔 2)、`estimPicks.mjs` 3(入口).`readStrategies` 為同步函數,不適用.
  - 測試:`unit-pathAtCall`.
- **WS-FW-03 寫策略檔之失敗**:`writeStrategy` 之任何失敗(序列化、寫暫存檔、改名)一律 throw `invalid fdData: must allow writing strategy files`(code 同上),由適應函數向外傳,`estimKeys` reject、求解中止、其後不再寫檔;既有檔不變、不留暫存檔.改名遇占用類錯誤(`EPERM`、`EBUSY`、`EACCES`;Windows 下目標檔被他行程開著)重試至多 10 次(`RETRIES_RENAME`,間隔 50、100、…、500 毫秒);不退回就地覆寫.五種演算法與三個上層進入點皆原樣 reject.
- **WS-FW-04 暫存檔改名**:策略檔以 wsemi `fsWriteTextAtomic` 寫出(同資料夾暫存檔再改名),不就地寫目標;內容為 `JSON.stringify(res, null, 2)`(與原 `fsWriteJson(…, { useFormat: true })` 逐位元組相同).
- **WS-FW-05 讀取端略過暫存檔**:`readStrategies` 不列出名稱為 `<雜湊格式策略檔名>.<pid>-<時間戳>-<隨機碼>.tmp`(`ptnTmpStrategy`)之檔(寫入中或行程中止所殘留);其他名稱之檔照舊.樣式依 wsemi 之暫存檔命名,測試以實際寫入時之暫存檔名核對.
- **WS-FW-06 舊策略檔讀不出可比較之內容時拒寫**:覆寫前(`checkSavable`,存檔前重跑之前之預查與寫入前之比較,WS-FW-09)以 `readStrategyOld` 讀目標檔:讀取回 `ENOENT` 即無舊檔,照常寫入;其他讀取失敗(被他行程獨占 `EBUSY`、無權限 `EPERM`／`EACCES`、目標是資料夾 `EISDIR` 等)reject `invalid fdData: must allow reading existing strategy files`,`code` 為系統錯誤碼(無碼者 `E_READ`);非 json、非物件者 `code` 為 `E_PARSE`.通過身分(`tkid`／`name`／`interval`／`keys`)判斷後,先解讀舊檔之口徑(`readBasisOld`),以下任一 ⇒ `E_PARSE`:`settings` 非一般物件(含缺漏);`settings.unit` 有值(非 `null`)而 `buildBaseUnitNotional` 解析拋錯;`settings.timeBasis` 非缺漏／`null`／`'open'`／`'span'`;`'span'` 而 `intervalSec` 非正整數(`'open'` 時不看 `intervalSec`).兩口徑皆可解讀而不同者依 WS-BU-08、WS-TB-04 覆寫(不比較,故不讀舊績效欄);要比較等效年化時,舊值須為空字串(無交易,視為 0)或含 `%` 且剔除後為有效數字之字串(`chkRatioOld`,與 `p2r` 之解讀一致),否則同上 `E_PARSE`(缺 `summary`、缺欄、數值型別亦屬之).拒寫即求解中止,舊檔不變、不留暫存檔;不重試讀取.身分欄(`tkid`／`name`／`interval`／`keys`)缺漏或型別不合者照舊不比對(WS-KN-02:非比較新舊解所需,為雜湊碰撞之額外防護).
- **WS-FW-07 策略夾不得為指向資料夾之連結**:`chkNotLinkFolder` 以 `path.resolve` 後「本身之種類(`kindSelf`,內以 wsemi `fsGetEntryKind`)為連結而跟隨連結為資料夾」判定(含符號連結、junction、掛載點型目錄連結;他行程同時建立之實體夾,其本身之種類不是連結,不誤判).**本身之狀態一律先讀,不以「跟隨後是資料夾」為前提**:以之為前提者,既有之檔案與尚不存在者讀不到時即放行,其後先建出資料夾才失敗,或報為建夾失敗.跟隨後或本身之狀態讀不到(權限、占用、開檔數過多等)者無從得知是否為連結,不報為連結,亦不放行:寫入端與讀取端皆 throw `failed to read the strategy folder`,系統錯誤碼在 `err.code`.本身或跟隨後之錯誤碼為 `ENOENT`、`ENOTDIR`、`ELOOP`、`ENAMETOOLONG`(單一常數 `CODES_ABSENT`)者為不存在(含懸空或循環之連結),不屬讀不到.寫入端四個進入點(`chkFdData`)與建夾前(`ensureFdData`;**檢測須先於 `fsCreateFolder`**)throw `invalid fdData: must not be a link to a folder`;`readStrategies` throw `invalid fd: must not be a link to a folder`(非字串、含 NUL、不存在、檔案、指向已不存在資料夾之連結者照舊回空陣列).只判定末段:上層路徑經連結者不受限.`path.resolve` 不可省:Windows 上 wsemi 對末段為 `.` 之路徑不核對掛載點(`<掛載點>\.` 會被當實體夾).
- 為何改名重試 10 次:2026-11-30 探測中,1 個讀者持續讀單一檔時預設 3 次有部分寫入失敗、10 次皆成功;掃描多檔時兩者皆 0 失敗;2 個讀者不停讀同一檔之極端情境兩者仍多數失敗(數字見經驗檔)——重試只降低機率,仍失敗即 reject.
- **WS-FW-08 拒絕訊息不含輸入值**(跨套件規格〈輸入參數之檢測機制〉V20):四個進入點之位置參數、`calcLevelNumTrade` 之 `numTrade` 與覆寫前之雜湊碰撞,訊息一律為固定文字,不內插輸入值、檔名、路徑或既有檔之內容:`name`、`symbol`、`interval`、`fdOhlc`、`fdParam`、`timeStart`、`timeEnd`、`fdData` 為 `invalid <名稱>: must be a non-empty string`;`mode` 為 `invalid mode: must be 'long' or 'short'`;`keys` 為 `invalid keys: must be a non-empty array`;`comps`(非字串與段數不為 3 皆同)為 `invalid comps: must be a string 'a,b,c' of three counts`;`numTrade` 為 `invalid numTrade: must be a number`;碰撞為 `hash collision: the existing strategy file has different keys` 或 `… has a different tkid, name or interval`.
  - 盤點:`git grep -n -F "${" -- src | grep -E "Error\("`,命中須只有以程式常數代入者(`invalid ${name}: …` 之 `name` 為呼叫端之常數、上限常數、經格式檢查之系統錯誤碼).站點全集(本輪):`_fsData.mjs` 1、`calcLevelNumTrade.mjs` 1、`estimComps.mjs` 10、`estimFinder.mjs` 5、`estimKeys.mjs` 11、`estimPicks.mjs` 8,皆已套.刻意不套:`readStrategies` 對無效 `fd` 印出之 `invalid fd[…]`(主控台之提示而非錯誤,WS-RS-04).
  - 測試:`unit-rejectMessage`〈WS-FW-08〉(每一參數 × 8 種無效值,含 `Symbol` 與無原型物件等轉字串即拋錯者).
- **WS-FW-09 寫入前重做比較**:存檔前重跑為非同步,重跑前之預查結果於重跑後可能已過時.是否寫入一律以**寫入前之比較**為準:於同一段同步程式內重讀同名檔 → 身分、`keys`、口徑、等效年化之判斷(`checkSavable`,同步函數)→ `writeStrategy`,其間不得有 `await`.無存檔前重跑者只做這一次比較;有者另於重跑前預查一次(已有較佳者免重跑).覆寫之日誌(較差者、基礎單位口徑不同、時間口徑不同三種)由寫入前之比較(`checkSavable`)以引數陣列回傳,於 `writeStrategy` 成功之後才印;預查之回傳不印,寫入失敗者不印,新檔無日誌.故日誌所稱之覆寫皆已完成,實際覆寫者恰印一次.比較所用之新值見 WS-FW-10.
  - 盤點:`git grep -n "checkSavable(\|writeStrategy(" -- src/estimKeys.mjs`:`writeStrategy` 之呼叫 1 處,其前一個敘述段即 `checkSavable`;`checkSavable` 內不得有 `console.log`.
  - 測試:`unit-rejectMessage`〈WS-FW-09〉(重跑期間他寫入者寫入較佳、較差、讀不出、含基礎單位者;同一行程同時求解兩次);`unit-estimKeysWriteFail`〈WS-FW-03〉(三種覆寫之日誌:寫入失敗者不印、成功者於改名之後恰印一次).
  - 剩餘之間隙:重讀至改名完成之間,另一執行緒或行程恰寫入同名檔者仍可能被覆寫(見下〈已知限制〉).
- **WS-FW-10 存檔前重跑者以重跑之成績決定入庫**(2026-12-29):`opt.useRunStrategyBeforeSave` 為 `true` 時,落地之內容為重跑之摘要,故入庫之判斷須與之同源——①重跑後以其摘要重算三門檻(`isPass`),未達任一者不寫檔;②寫入前之優劣比較一律用重跑之等效年化(不論檔名是否改變).評估核心之成績於重跑之前只作為**略過重跑**之依據:核心未達三門檻,或預查得同名檔已有不低於核心值之策略者,不重跑亦不寫.重跑之成績無法解讀者(空字串、非數字、非字串)之處置同評估核心(`p2r` 解讀為 0:不達門檻即不寫;門檻不設限者以 0 比較).口徑不同而覆寫者(WS-BU-08、WS-TB-04)不比優劣,但重跑仍須達門檻.回傳給最佳化函數之適應值一律為評估核心者(2026-12-29 裁定),重跑之適應值只寫入檔內:同一設計變數組恆得同一適應值,搜尋不因有無重跑、是否重複而異.
  - 為何:兩者不同時(核心為近似、欄位精簡、跨級距),以核心值判斷會使較差之重跑結果覆寫既有較佳策略,或使策略庫存有未達門檻之策略.核心與重跑相同者(官方快速評估配官方重跑)之策略檔、回傳值與日誌逐位不變.
  - 盤點:`git grep -n "isPass(\|checkSavable(\|rCmp" -- src/estimKeys.mjs`:`isPass` 呼叫 2 處(核心、寫入前)、`checkSavable` 呼叫 2 處(預查用核心值 `rCore`,寫入前用 `rCmp`)、`rCmp` 取自寫出之摘要(WS-FW-11)1 處.
  - 測試:`unit-estimKeysPerf`〈WS-FW-10〉7 案、〈WS-PF-02、WS-PF-03〉各 1 案.
- **WS-FW-11 寫出與判斷同源**(2026-12-31):欲寫入之摘要(有存檔前重跑者為重跑所得,無重跑者為評估核心所得)先以 `summaryAsWritten`(`src/_fsData.mjs`:以鍵 `summary` 包住後序列化一次再解析,使 `toJSON` 收到之鍵同實際寫出時)轉為寫出後讀回之內容,其後之衍生欄位(`genRes`:`fitness`、`numTrade`、`levelNumTrade`、`tkid`)、檔名、三門檻(`isPass`)、與既有策略之比較(`checkSavable`)、寫出與 `lbEq` 皆由它而來,不再讀記憶體內之原物件.無法序列化者(`BigInt`、循環參照、`toJSON` 拋錯)於比較與寫入之前即 throw WS-FW-03 之訊息.寫出者為 `null` 時 reject,為字串等非物件時視為無各欄而未達門檻.
  - 為何:記憶體內之摘要可帶 `toJSON`、存取器或不可列舉之屬性,其值可與寫出者不同;以記憶體之值判斷會寫出未達門檻之策略,或以較差者覆寫較佳者.只修其中一處(如只修 `lbEq`)則其餘各處仍不同源.
  - 記憶體內之值仍使用之處(刻意):評估核心之適應值(回傳給最佳化函數,WS-FW-10)、日誌之摘要(`更新最佳解`、`可用參數組`)、達三門檻與預查之前置判斷(只決定是否續行;未達者不序列化,故記憶體內低估之策略不入庫,同 WS-FW-10).
  - 摘要為字串與有限數值之一般物件者,序列化前後相同,策略檔、回傳值與日誌逐位不變.
  - 盤點:`git grep -n "r\.summary" -- src/estimKeys.mjs`:寫檔區塊(`if (b)` 之內)只有 `summaryAsWritten(r.summary)` 1 處;其餘為評估核心之衍生(適應值、門檻、日誌)與預查之檔名.
  - 測試:`unit-estimKeysPerf`〈WS-FW-11〉(各案皆含有與無存檔前重跑兩條路徑).
- 已知限制:同資料夾之他寫入者(例如另一個求解行程)恰於本套件「重讀舊檔 → 比較 → 改名」之間寫同一 `tkid` 時,後寫者覆蓋(WS-FW-09 只縮短此間隙,未以鎖排除);就地覆寫(非原子)之他寫入者正在寫時讀到半份即拒寫(原子寫入之寫者間探測無誤判);策略夾於進入點與建夾檢測之後才換成連結者不再複核;目標策略檔為符號連結者**拒收**寫入:覆寫前讀舊檔照舊跟隨連結(WS-FW-06);需寫入時(新解較佳、口徑不同須覆寫、或連結指向不存在)wsemi `fsWriteTextAtomic` 拒收連結目標,本套件 reject `invalid fdData: must allow writing strategy files`(無 `code`),不取代連結、不經之寫入;不需寫入者照常完成.依據:wsemi 1.9.91 起之行為(1.9.99 之 `src/_fsWriteAtomic.mjs` 第 97 ~ 101 行,`src/_fsData.mjs` 之 `writeStrategy` 以 `chkFsResult` 轉為固定訊息);1.9.90 以前為改名取代該連結.
  - 盤點(寫入):`git grep -n -E "fsWrite|fsCreate|fsDelete|fsClean|fsRename|writeFile|mkdirSync|rmSync|unlink|renameSync|copyFile" -- src`.站點全集(2026-11-30):`src/_fsData.mjs` 之 `fsCreateFolder`(1 處,`chkFsResult`)、`fsWriteTextAtomic`(1 處,`chkFsResult`),其餘命中為匯入列與註解;`src/readStrategies.mjs` 之 `@example` 註解 2 處(文件範例,非執行碼).清空、刪除站點 0;決定寫入目標之路徑 opt 0(寫入目標只有必須參數 `fdData`).`toolg/`(建置腳本,依跨套件標準寫法)與 `g.mjs`(示範腳本,用原生 `fs`,失敗即拋)不在此列.
  - 盤點(讀舊檔與連結):`git grep -n -E "fsReadJson|readStrategyOld|chkRatioOld|chkNotLinkFolder|chkFdData" -- src`.站點全集:覆寫前讀舊檔 1 處(`readStrategyOld`,`checkSavable` 內,預查與寫入前之比較 2 個呼叫點共用);比較舊績效 1 處(`chkRatioOld`);列舉讀取 1 處(`readStrategyListed`,`readStrategies` 內 2 個呼叫點共用;非 json 者照舊略過或 `data` 為 `null`,讀不到者 throw,WS-RS-02);連結檢測:寫入端 `chkFdData`(4 進入點)+ `ensureFdData`、讀取端 `readStrategies` 1 處.
  - 測試:`test/unit-estimKeysWriteFail.test.mjs`(WS-FW-01 ~ 05)、`test/unit-estimKeysRefuse.test.mjs`(WS-FW-06、07;持檔以子行程 `test/tools/holdFileRun.mjs`、掛載點型連結以 `mountvol` 取磁碟區 GUID,二者僅 Windows,他平台略過);共用工具 `test/tools/strategyFs.mjs`.單檔指令:`npx mocha test/unit-estimKeysRefuse.test.mjs --no-parallel --timeout 30000`.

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
- **WS-RS-05 `tid` 與舊式檔名原樣切開**(2026-12-29):`readStrategies` 以原生 `split` 依 `cont.dlmSeps` 切 `tid`、依 `cont.dlmPkgs` 切舊式檔名,不去各段之前後空白、不略過空段,使 `ps`、`mode` 與 `tid`、`tkid` 一致(接回即原字串).不用 wsemi `sep`(會去空白並剔除空段).舊式檔名之首段為空者無 `tid`,照舊略過.主檔名只剔除**尾端**之 `.json`(`/\.json$/`),名稱內其他位置之 `.json` 屬各段之內容,原樣保留;不用 wsemi `replace`(取代全部出現處).
  - 盤點:`git grep -n -E "sep\(|from 'wsemi/src/sep" -- src` 須為 0 筆;`git grep -n "split(" -- src` 為 5 筆(`readStrategies` 3 處、`estimComps` 之 `comps` 1 處、`estimKeys` 之 WS-KN-03 1 處);`git grep -n -E "replace(All)?\(" -- src` 為 5 筆(`readStrategies` 去副檔名 1 處;`p2r`、`_fsData` 去 `%` 各 1 處、`_abbrId` 之縮寫 2 處,皆非去副檔名).
- 測試:`test/unit-readStrategies.test.mjs`〈讀不到時throw, 不當成沒有〉21 案(`fd` 狀態、列舉與檔案內容各以 `EPERM`、`EBUSY`、`EMFILE`;`fd` 之 `lstat` 逐次失敗,與只有 `lstat` 失敗者〔實體資料夾與連結〕;列舉之前該夾被移除;連結所指讀不到;他行程真實獨占;不讀內容者不受影響;`ENOENT` 與不存在、過長、檔案、懸空連結、含 NUL、非字串之對照;系統未提供錯誤碼者不含 `code` 欄;無效之 `fd` 不論型別皆不拋錯).注入一律斷言命中次數(`test/tools/strategyFs.mjs` 之 `failAt`).單檔指令:`npx mocha test/unit-readStrategies.test.mjs --no-parallel --timeout 30000`.
- 破壞性變更:見 README〈Breaking changes〉.
