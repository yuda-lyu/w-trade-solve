# w-trade-solve
A tool for solve trade params.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-trade-solve.svg?style=flat)](https://npmjs.org/package/w-trade-solve) 
[![license](https://img.shields.io/npm/l/w-trade-solve.svg?style=flat)](https://npmjs.org/package/w-trade-solve) 
[![npm download](https://img.shields.io/npm/dt/w-trade-solve.svg)](https://npmjs.org/package/w-trade-solve) 
[![npm download](https://img.shields.io/npm/dm/w-trade-solve.svg)](https://npmjs.org/package/w-trade-solve) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-trade-solve.svg)](https://www.jsdelivr.com/package/npm/w-trade-solve)

## 定位
交易策略之參數求解與策略檔產製工具

## 何時用 / 不適用
- 適用:指定因子 key,以最佳化演算法(PSO、RGA、DE、HS、ACO)在一段 K 線上率定各門檻與止盈止損,達門檻者存為策略檔(`estimKeys`;門檻格點預設 -2~2,適用於正規化之因子序列;他種尺度以 `opt.thsCond` 指定)
- 適用:自因子資料夾挑 key 與組成,探索新策略(`estimPicks`、`estimComps`、`estimFinder`;每次呼叫解一組,反覆探索由呼叫端迴圈;`estimFinder` 之時間窗預設為固定日期,請給 `opt.timeStart`、`opt.timeEnd`)
- 適用:同一策略種類與交易次數級距之策略檔只保留等效年化較佳者,並以 `readStrategies` 讀回策略資料夾
- 不適用:單純回測、訂單結算與績效摘要請用 w-trade-backtest;自抓行情、算因子到擴建策略庫之整套流程請用 w-trade-strategy
- 不適用:與交易無關之通用數值最佳化請用 w-optimization;因子序列之計算與正規化請用 w-data-trade(`dataConvert`;本套件只讀已備好之序列檔);自策略庫挑選策略之政策請用 w-trade-adaptivess

## API 一覽
<!-- wpt:api:start files=WTradeSolve.mjs -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WTradeSolve.estimFinder | ott, name, symbol, interval, fdOhlc, fdParam, fdData, [opt], [opt.mode], [opt.timeStart], [opt.timeEnd], [opt.comps], [opt.random] | 以隨機之交易方向與指標組成求解最佳策略 |
| WTradeSolve.estimComps | ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, mode, comps, fdData, [opt], [opt.random] | 依指標組成comps隨機挑選keys，再率定各key之門檻與止盈止損，求解最佳策略 |
| WTradeSolve.estimPicks | ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, mode, funPickKeys, fdData, [opt], [opt.funFilterKeysNorm], [opt.funFilterKeysIndex], [opt.funFilterKeysVolumn] | 由fdParam內全部指標key分類後挑選keys，再率定各key之門檻與止盈止損，求解最佳策略 |
| WTradeSolve.estimKeys | ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, mode, keys, fdData, [opt], [opt.methodOml], [opt.thsTp], [opt.thsSl], [opt.thsCond], [opt.levelNumTradeBounds], [opt.intervalSec], [opt.timeBasis], [opt.thNumTrade], [opt.thRWin], [opt.thREquivalentCumuProfitOrLossFinalNormYear], [opt.funRunStrategyCustom], [opt.useRunStrategyBeforeSave], [opt.funRunStrategyCustomBeforeSave], [opt.useShowLog], [opt.provideData], [opt.uIni], [opt.unit] | 針對指定keys率定各key之門檻與止盈止損，求解最佳策略 |
| WTradeSolve.readStrategies | fd, [opt], [opt.readContent], [opt.fromContent] | 讀取儲存策略資料夾內各策略檔資訊 |
| WTradeSolve.genTid | coin, interval, mode, keys | 產生策略種類識別碼tid |
| WTradeSolve.genSid | coin, interval, mode, conds | 產生策略識別碼sid |
| WTradeSolve.genStrategyFileName | coin, interval, mode, keys, settings, summary, [opt], [opt.levelNumTradeBounds] | 產生策略儲存檔名 |
| WTradeSolve.calcLevelNumTrade | numTrade, [opt], [opt.levelNumTradeBounds] | 計算交易次數所屬級距代碼levelNumTrade |
| WTradeSolve.calcFitness | settings, summary | 計算策略適應值fitness |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-trade-solve
```

## 用法
以合成之 4hr K 線與一個因子序列率定門檻(不連網;會在目前資料夾建立 `_demo_solve/`):
```js
import fs from 'fs'
import path from 'path'
import ott from 'w-trade-backtest/src/ott.mjs'
import wts from 'w-trade-solve'

//合成 20 根 4hr K 線與一個因子序列; 各序列以`${key}.json`存於 fdOhlc、fdParam
let fdOhlc = './_demo_solve/ohlc'
let fdParam = './_demo_solve/param'
let fdData = './_demo_solve/strategies'
fs.mkdirSync(fdOhlc, { recursive: true })
fs.mkdirSync(fdParam, { recursive: true })
let arrOhlc = []
let arrParam = []
let c = 100
for (let i = 0; i < 20; i++) {
    let time = new Date(Date.UTC(2020, 0, 1) + i * 4 * 3600 * 1000).toISOString().slice(0, 19)
    let o = c
    c = c + Math.sin(i * 0.31) * 2 + Math.cos(i * 0.11) * 1.5
    arrOhlc.push({ time, Open: o, High: Math.max(o, c) + 1, Low: Math.min(o, c) - 1, Close: c })
    arrParam.push({ time, param: Math.sin(i * 0.17) })
}
fs.writeFileSync(path.resolve(fdOhlc, 'btc_price_4hr.json'), JSON.stringify(arrOhlc))
fs.writeFileSync(path.resolve(fdParam, 'price_ohlc_Close_param_ma_1day.json'), JSON.stringify(arrParam))

//estimKeys, 以最佳化率定[止損, 止盈, 各 key 門檻], 達三門檻之策略存入 fdData
let keys = ['price_ohlc_Close_param_ma_1day']
let m = await wts.estimKeys(ott, 'btc', 'BTCUSDT', '4hr', fdOhlc, fdParam, arrOhlc[0].time, arrOhlc[19].time, 'long', keys, fdData, {
    thsTp: [3], //止盈候選(%)
    thsSl: [2], //止損候選(%)
    thNumTrade: 5,
    thRWin: 0.5,
    thREquivalentCumuProfitOrLossFinalNormYear: 0,
    Np: 8,
    NContiguous: 5,
})
console.log(m.bestSolution.ps.length) //設計變數個數 = 2(止損、止盈) + keys 個數
// => 3

//readStrategies, 讀回策略檔(求解為隨機, 各值每次執行不同)
let ss = wts.readStrategies(fdData, { readContent: true })
console.log(ss.length > 0, ss.every((s) => s.data.mode === 'long'))
// => true true
```

#### Example:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-trade-solve/blob/master/g.mjs)]
```alias
import fs from 'fs'
import path from 'path'
import ott from 'w-trade-backtest/src/ott.mjs' //時區時間函數由外部傳入, 建議用此台北時區之ott(其他時區用同檔之buildOtt); 自行以dayjs包裝者之結果可能隨主機時區而異
import wts from 'w-trade-solve'


async function test() {

    //示範用資料夾, fdOhlc 放 K 線序列, fdParam 放指標參數序列, 各以 `${key}.json` 儲存
    //  fdData 為求得策略之儲存資料夾, 不存在時由 estimKeys 自動建立
    let fdOhlc = './tmp/data-ohlc'
    let fdParam = './tmp/data-param'
    let fdData = './tmp/data-strategy'
    fs.rmSync(fdData, { recursive: true, force: true })
    fs.mkdirSync(fdOhlc, { recursive: true })
    fs.mkdirSync(fdParam, { recursive: true })

    //name, symbol, interval, 幣種設定
    //  name 與 interval 用於組出 K 線序列 key(`${name}_price_${interval}`)與縮寫 tid
    let name = 'btc'
    let symbol = 'BTCUSDT'
    let interval = '4hr'

    //arrOhlc 與 arrParam, 20 根 4hr K 線與對應之指標序列(以 sin/cos 合成之示範資料)
    let arrOhlc = []
    let arrParam = []
    let c = 100
    for (let i = 0; i < 20; i++) {
        let time = new Date(Date.UTC(2020, 0, 1) + i * 4 * 3600 * 1000).toISOString().slice(0, 19)
        let o = c
        c = c + Math.sin(i * 0.31) * 2 + Math.cos(i * 0.11) * 1.5
        arrOhlc.push({ time, Open: o, High: Math.max(o, c) + 1, Low: Math.min(o, c) - 1, Close: c })
        arrParam.push({ time, param: Math.sin(i * 0.17) })
    }
    fs.writeFileSync(path.resolve(fdOhlc, 'btc_price_4hr.json'), JSON.stringify(arrOhlc), 'utf8')
    fs.writeFileSync(path.resolve(fdParam, 'price_ohlc_Close_param_ma_1day.json'), JSON.stringify(arrParam), 'utf8')

    //keys, 待率定門檻之指標 key, 各 key 於 fdParam 內須有對應之 `${key}.json`
    let keys = ['price_ohlc_Close_param_ma_1day']

    //estimKeys, 以最佳化演算法率定[止損, 止盈, 各 key 門檻], 逐次以 runStrategy 回測並取 fitness 最小者
    //  滿足 thNumTrade / thRWin / thREquivalentCumuProfitOrLossFinalNormYear 三門檻之參數組會存入 fdData
    //  opt 除下列各欄位外皆傳遞至演算法, 故可一併給 Np / NContiguous 等求解設定
    let m = await wts.estimKeys(ott, name, symbol, interval, fdOhlc, fdParam, arrOhlc[0].time, arrOhlc[19].time, 'long', keys, fdData, {
        thsTp: [3], //止盈候選(%), 僅給 1 點使示範較快收斂
        thsSl: [2], //止損候選(%)
        thNumTrade: 5, //至少 5 筆交易才存檔
        thRWin: 0.5, //勝率至少 50% 才存檔
        thREquivalentCumuProfitOrLossFinalNormYear: 0, //等效年化盈虧至少 0 才存檔
        methodOml: 'PSO', //可選 'RGA' / 'DE' / 'HS' / 'PSO' / 'ACO', 預設 'PSO'
        Np: 8, //PSO 之粒子數, 預設 40
        NContiguous: 5, //最佳解連續未更新次數上限, 預設 100
    })

    //停止機制, 由所選演算法之設定決定, 此處為 NContiguous 達 5 而停止
    console.log(m.stopMode)
    // => 'stop by iContinue[5] >= NContiguous[5]'

    //設計變數為[止損, 止盈, 各 key 門檻], 故個數為 2 + keys 個數
    //  各 key 門檻之解值帶有平移量 10, 大於 0 代表'>'條件、小於 0 代表'<'條件, 還原時扣除平移量
    //  estimKeys 為隨機求解, 故以下各數值每次執行皆不同, 僅結構固定
    console.log(m.bestSolution.ps.length, m.bestSolution.ps)
    // => 3 [
    //   { ind: 0, value: 0.02 },
    //   { ind: 0, value: 0.03 },
    //   { ind: 63, value: -9.799999999999999 }
    // ]

    //readStrategies, 讀回 fdData 內之策略, tkid 為`${tid}:${交易次數級距}`, 同 tkid 僅保留等效年化盈虧最佳者
    let ss = wts.readStrategies(fdData, { readContent: true })
    ss.sort((a, b) => (a.tkid < b.tkid ? -1 : (a.tkid > b.tkid ? 1 : 0))) //列檔順序隨作業系統而異, 依 tkid 排序使輸出固定
    console.log(ss.map((s) => {
        return `${s.tkid} → ${s.rEquivalentCumuProfitOrLossFinalNormYear}`
    }))
    // => [
    //   'long ║ p_ohlc_c_param_ma_1day:1 → 194.67%',
    //   'long ║ p_ohlc_c_param_ma_1day:11 → 839.50%',
    //   'long ║ p_ohlc_c_param_ma_1day:2 → 644.83%'
    // ]

    //策略內容含還原後之 conds(門檻已扣除平移量)與回測所用之 settings
    console.log(ss[0].data.conds, ss[0].data.settings)
    // => [ { key: 'price_ohlc_Close_param_ma_1day', sym: '<', th: 0.3 } ] {
    //   uIni: 1000,
    //   uTrade: 1,
    //   rTakeProfit: 0.03,
    //   rStopLoss: 0.02,
    //   rFee: 0.0005
    // }

    //genTid, 策略種類識別碼, 僅由 mode 與 keys 決定, 並將 `${name}_`、`${interval}_` 等樣式縮寫
    console.log(wts.genTid('btc', '4hr', 'long', keys))
    // => 'long ║ p_ohlc_c_param_ma_1day'

    //calcLevelNumTrade, 交易次數之級距代碼, 使不同交易次數規模之策略各自保留最佳者
    console.log(wts.calcLevelNumTrade(3), wts.calcLevelNumTrade(30), wts.calcLevelNumTrade(300))
    // => 1 12 102

    //genStrategyFileName, 策略儲存檔名, 為`${mode}_${級距}_${雜湊16碼}.json`, 雜湊由coin、interval、tid與級距算出
    //  檔名為tkid之純函數且長度固定, 同tkid恆對應同一檔名, 故存檔端可直查覆寫而不需列舉全庫
    console.log(wts.genStrategyFileName('btc', '4hr', 'long', keys, {}, { numTrade: 30, rEquivalentCumuProfitOrLossFinalNormYear: '31.25%' }))
    // => 'long_12_b13ab15faf71e367.json'

    //calcFitness, 求解所用之目標函數值, 越小越佳, 由勝率(權重 2)與等效年化盈虧(權重 1)組成
    console.log(wts.calcFitness({ uIni: 1000 }, { numTrade: 30, uEquityFinal: 1200, rWin: '60%', rEquivalentCumuProfitOrLossFinalNormYear: '25%' }))
    // => 1.3

}
test()
    .catch((err) => {
        console.log('catch', err)
    })


```

### 研究用本金與基礎單位(`opt.uIni`、`opt.unit`)
`estimKeys`(及經 `opt` 原樣傳遞之 `estimPicks`／`estimComps`／`estimFinder`)可另給:

| 選項 | 形狀 | 行為 |
|---|---|---|
| `uIni` | 有效正數(數字或數字字串),預設 1000 | 通過檢測即轉為數值,寫入策略之 `settings.uIni`(研究用本金;只是夠大之名目值,績效以等效年化計).給予而非有效正數即 throw `invalid opt.uIni: must be a positive number` |
| `unit` | 一般物件 `{ rule, buffer, units }`,預設 `null` | 下單之基礎單位 = 交易所之最小可下單數量(`w-trade-backtest` ≥ 1.1.40 之 `settings.unit`;`rule = { stepSize, minQty, minNotional }`,各為有效數字或數字字串且大於 0,可另帶查得時刻與來源等記錄欄,原樣落地).通過檢測後複製,並以 `buildBaseUnitNotional` 回傳之轉型後選項(`rule` 三欄、`buffer`、`units` 皆為數值,`units` 為整數;`buffer`、`units` 為 `null` 或未給時為預設 0.1 與 1,不寫入 `null`)覆蓋副本之對應欄位(本套件不另自行轉換;交易規則之記錄欄與 `unit` 之其他欄原樣保留),寫入策略之 `settings.unit`(每個策略各一份副本),回測依此定每單名義(不讀 `uTrade`).無效即 throw(訊息以 `invalid opt.unit` 起頭、不含輸入值),於載入數據前.檢測用 `w-trade-backtest/src/buildBaseUnitNotional.mjs`(與回測各路徑檢測 `settings.unit` 者同一函數) |

- 未給 `uIni` 與 `unit`(或為 `null`)時,策略之 `settings` 與求解行為逐位不變(`{ uIni: 1000, uTrade: 1, rTakeProfit, rStopLoss, rFee: 0.0005 }`).
- 數值收數字或數字字串,通過檢測即轉為數值後使用與落地:策略檔內為數值,不是呼叫端給的原字串;`unit` 落地者即 `buildBaseUnitNotional` 回傳之轉型後選項(不偏離回測套件之解析).
- 給 `unit` 時 `settings` 為既有五鍵後接 `unit`;`uTrade` 仍記 1 但回測不讀.
- 給 `unit` 時,自訂評估核心(`funRunStrategyCustom`／`funRunStrategyCustomBeforeSave`)須依 `strategy.settings.unit` 計每單名義(例:`buildStrategyFastSession` 之 `evaluate` 原樣傳入 `settings`),否則策略檔所記之 `unit` 與摘要不一致.
- `unit` 之檢測以價格 1 試算一次(步長格數超過安全整數、或數量與名義超出雙精度範圍即拋錯);實際價位遠低於 1 且步長極小(格數過大)、或遠高於 1 而名義超出雙精度範圍者,於回測時才拋錯.
- **單一策略不設持倉門檻**:最大持倉名義(`summary.uTradeAllMax`;給 `unit` 時為實際名義,完整摘要另有同時持倉筆數 `numTradeAllMax`)是否超過 `uIni` 不檢、不剔除,只隨摘要落地;入庫三門檻與適應函數不變(皆與本金之大小無關).持倉組合是否超過本金由挑選端判定,不在本套件.
- 檔名只依幣種、週期、指標組成與交易次數級距;`unit` 只改每單名義、不改進場與交易次數,故同一策略之檔名不變.
- **新舊口徑混存**:同 tkid 已有策略時,若既有策略檔之 `settings.unit` 與本次不同(一方有一方無,或交易規則三欄、緩衝、單位數不同;查得時刻與來源不計,數字字串與數字之同值視為相同),不以等效年化比較,以本次口徑覆寫,並於 `useShowLog` 為 `true` 時於日誌記一行警告(不帶值);口徑相同者照舊以等效年化比較.
- `useShowLog` 之日誌:未給 `unit` 時「每次下單金額」為 `uTrade`;給 `unit` 時各單名義依基礎單位而異,改顯示「最大持倉名義(基礎單位)」(摘要之 `uTradeAllMax`,摘要缺此欄時為空字串).
- 測試(以模組解析鉤子模擬回測套件缺檔與替換其函數)需 Node ≥ 20.6(或 18.19)之 `module.register`;不支援之版本略過該案並印出原因.

```js
let m = await wts.estimKeys(ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, 'long', keys, fdData, {
    uIni: 10000, //研究用本金
    unit: { rule: { stepSize: 0.001, minQty: 0.001, minNotional: 20, asOf: '2026-01-01T00:00:00', source: 'exchangeInfo' }, buffer: 0.1, units: 1 }, //交易規則之數值為例
})
```

### 條件門檻之格點與交易次數之級距(`opt.thsCond`、`opt.levelNumTradeBounds`)
`estimKeys`(及經 `opt` 原樣傳遞之 `estimPicks`／`estimComps`／`estimFinder`)可另給:

| 選項 | 形狀 | 行為 |
|---|---|---|
| `thsCond` | 陣列且至多 1,001 點,元素為有效數字或數字字串,轉為數值後須嚴格遞增;`null`、空陣列或未給為預設 `null` | 各 key 之條件門檻改以此為格點(各 key 共用,`>` 與 `<` 兩方向相同)。每個 key 之設計變數可用值為格點數之 2 倍(兩方向各一組),入庫之 `conds[].th` 必為所給格點之一(原值,不取捨小數位;還原時查表,不經浮點運算)。**轉為數值之格點全量記於每個策略檔之 `solve.thsCond`**(點數越多,每檔越大)。無效即 throw `invalid opt.thsCond: must be a non-empty array of at most 1001 strictly increasing finite numbers`(不含輸入值) |
| `levelNumTradeBounds` | 陣列且至多 101 個,元素為正整數或整數字串,轉為數值後須嚴格遞增;`null`、空陣列或未給為預設 `null` | 交易次數之級距改以此為各級距之下界:級距代碼 = 不大於交易次數之最大下界(小於首個下界者為 0,末級距不設上限;例:`[1, 3, 6]` 時 0 → 0、1 ~ 2 → 1、3 ~ 5 → 3、≥ 6 → 6)。`tkid` 為 `${tid}:${級距}@${下界以逗號串接}`,檔名仍為 `${mode}_${級距}_${雜湊16碼}.json`(雜湊輸入含此 `tkid`)。**轉為數值之下界記於每個策略檔之 `tkid` 與 `solve.levelNumTradeBounds`**。無效即 throw `invalid opt.levelNumTradeBounds: must be a non-empty array of at most 101 strictly increasing positive integers`(不含輸入值) |

- 檢測之時點:直接呼叫 `estimKeys` 時,於建立 `fdData` 與載入數據之前;經 `estimPicks`／`estimComps`／`estimFinder` 呼叫時,`fdParam` 內指標 key 之列舉與 `funFilterKeys*` 回呼先於檢測執行(不寫檔),檢測仍先於建立 `fdData` 與寫檔(與 `uIni`、`unit` 相同)。
- 未給 `thsCond` 與 `levelNumTradeBounds`(或為 `null`)時,格點、級距、`tkid`、檔名、策略檔內容與求解行為逐位不變(格點為 -2 ~ 2、步長 0.1 共 41 點,還原之門檻取至小數 3 位;級距為 `calcLevelNumTrade` 之預設)。
- 格點宜以整數相除產生(例:`Array.from({ length: 31 }, (v, i) => (i - 15) / 5)` 得 -3、-2.8、…、3),各點即為其十進位寫法之值;以 `start + k * step` 累加者帶浮點誤差,會原樣落地(例 `0.30000000000000004`)。
- 格點超出 ±2 時,解值之平移量隨之放大(平移量 = max(格點絕對值之最大者, 2) × 5;格點落於 ±2 內者同為 10),解值大於 0 仍代表 `>`、小於 0 代表 `<`;相鄰格點相距過近而平移後無法以雙精度分辨者視為無效。
- **同一資料夾混用不同級距設定**:級距設定不同者之 `tkid` 與檔名必不相同,故各自去重、互不覆寫(既有之策略不會被另一種級距設定之策略覆寫);同一策略種類之兩種級距版本會並存,讀取端以 `tkid` 之 `@` 後段或 `solve.levelNumTradeBounds` 區分。建議一個資料夾只用一種級距設定;**若混放,列舉全夾之下游(例如挑選池)須依級距設定分組(`tkid` 之 `@` 段或 `solve.levelNumTradeBounds`),勿跨設定合併計數**,否則同一策略會被算兩次。
- `calcLevelNumTrade(numTrade, { levelNumTradeBounds })` 與 `genStrategyFileName(coin, interval, mode, keys, settings, summary, { levelNumTradeBounds })` 亦收同一設定(第 2 / 第 7 參數為設定物件;`calcLevelNumTrade` 之第 2 參數非物件者——例如作為 `[3, 30].map(calcLevelNumTrade)` 之回呼時所收之索引——視為未給,照舊可用)。以自訂級距求得之策略,事後重算檔名(例如策略庫重算工具)須傳入同一設定(可取自策略檔之 `solve.levelNumTradeBounds`),否則得預設級距之檔名。
- `thsCond` 不參與檔名與 `tkid`(與止盈止損候選相同,屬搜尋空間);同一資料夾內以不同格點求得之同 `tkid` 策略照舊以等效年化比較、較佳者覆寫。
- **覆寫前比對 `keys`**:`tid` 由指標 key 縮寫而得(剔除 `${name}_`、`${interval}_` 等樣式),縮寫後相同而 key 不同者(例:週期 `4hr` 下 `btc_4hr_ma_1day` 與 `ma_1day`)之 `tkid` 與檔名皆同.同 `tkid` 已有策略時,除 `tkid`、`name`、`interval` 外另比對舊檔之 `keys`(舊檔有 `keys` 者)與本次相同,不同即 throw `hash collision: the existing strategy file has different keys`(`tkid`、`name`、`interval` 不同者為 `hash collision: the existing strategy file has a different tkid, name or interval`;訊息皆不帶檔名與各值),不以等效年化互相覆寫;`keys` 相同者行為不變,舊檔無 `keys`(舊版所存)者不比對.

```js
let m = await wts.estimKeys(ott, name, symbol, '1day', fdOhlc, fdParam, timeStart, timeEnd, 'long', keys, fdData, {
    thsCond: Array.from({ length: 31 }, (v, i) => (i - 15) / 5), //門檻格點 -3 ~ 3、步長 0.2
    levelNumTradeBounds: [1, 3, 6, 10, 20, 40], //交易次數之級距下界
})
```

### 每根 K 線之秒數與時間口徑(`opt.intervalSec`、`opt.timeBasis`)
`estimKeys`(及經 `opt` 原樣傳遞之 `estimPicks`／`estimComps`／`estimFinder`)可另給,名稱與語意同 `w-trade-backtest` 之 `settings.intervalSec`、`settings.timeBasis`(**需 `w-trade-backtest` ≥ 1.1.43**):

| 選項 | 形狀 | 行為 |
|---|---|---|
| `intervalSec` | 每根 K 線之秒數(正整數或整數字串;**判準由回測套件定**);預設 `null` | 附加於策略之 `settings.intervalSec`(以回測套件檢測後之轉型值寫入)。只給此鍵(或 `timeBasis` 為 `'open'`)不改任何績效數字。**須與 K 線之實際間距一致**(本套件與回測套件皆不檢查;不符時 `'span'` 之回測天數失真) |
| `timeBasis` | `'open'`(以 K 線開盤時刻計,同既有)或 `'span'`(計入每根 K 線之時距,須同時給 `intervalSec`);預設 `null`(等同 `'open'`) | 附加於策略之 `settings.timeBasis`。`'span'` 時持倉天數與回測天數依實際時點計,等效年化隨之改變,故**入庫門檻與適應值亦隨之**;交易次數與勝率不變,故級距與檔名不變 |

- 給予任一者時,以 `w-trade-backtest/src/barTime.mjs` 之預設匯出 `parseBarTime` 檢測(與回測各路徑同一函數;判準與訊息由回測套件定,訊息以 `invalid opt.intervalSec`、`invalid opt.timeBasis` 起頭,不含輸入值)。本套件之 `package.json` 對 `w-trade-backtest` 之下限須 ≥ 1.1.43(含該檔),不另處理舊版。檢測之時點同上節。
- 只附加有給之鍵(寫入 `parseBarTime` 回傳之轉型值),接於既有鍵(含 `unit`)之後,鍵序 `intervalSec`、`timeBasis`;未給時 `settings` 之鍵與鍵序逐位不變。
- **同 `tkid` 新舊並存時之口徑判斷**擴為「基礎單位 + 時間口徑」:缺 `timeBasis` 等同 `'open'`;`'open'` 時不計 `intervalSec`(既有策略與本次只差 `intervalSec` 者為同一口徑,照舊以等效年化比較);`'span'` 與 `'open'` 不同、`'span'` 之 `intervalSec` 不同亦不同,口徑不同時不比等效年化、以本次口徑覆寫,`useShowLog` 為 `true` 時日誌記一行 `警告: 既有策略與本次之時間口徑不同, 以本次口徑覆寫(不比較等效年化)`(只帶檔名)。
- **同一資料夾之所有寫入者須用同一時間口徑**(含長時間執行中之求解、重算與普測工具):因口徑不同即不比優劣而覆寫,在已改用 `'span'` 之資料夾以未給此二選項之呼叫端續跑,會把該呼叫端碰到之策略逐一改回 `'open'`(其中可能有變差者),之後再以 `'span'` 續跑又逐一改回,反之亦然;`'span'` 之秒數不同者亦同。轉傳此二選項之上游(例如策略庫套件之設定白名單)須先支援並確實轉傳,才可讓任何資料夾改用 `'span'`;同一資料夾之各輪設定須一致。
- 自訂評估核心(`funRunStrategyCustom`／`funRunStrategyCustomBeforeSave`)收到之 `strategy.settings` 含此二鍵,須依之計算(例:`buildStrategyFastSession` 之 `evaluate` 原樣傳入 `settings`),否則策略檔所記之口徑與摘要不一致。

```js
let m = await wts.estimKeys(ott, name, symbol, '1day', fdOhlc, fdParam, timeStart, timeEnd, 'long', keys, fdData, {
    intervalSec: 86400, //每根 K 線之秒數
    timeBasis: 'span', //依實際時點計持倉天數與回測天數
})
```

### 止盈止損候選(`opt.thsTp`、`opt.thsSl`)之檢測
止盈止損影響下單之金額與回測結果,故給了而無效即拒絕、不改用預設(跨套件規格〈輸入參數之檢測機制〉§11);`estimKeys`(及經 `opt` 原樣傳遞之 `estimPicks`／`estimComps`／`estimFinder`)之 `thsTp`、`thsSl`:

| 選項 | 形狀 | 行為 |
|---|---|---|
| `thsTp`(止盈)、`thsSl`(止損) | 陣列,元素為正數(數字或數字字串,通過即轉為數值使用並落地於 `solve.thsTp`、`solve.thsSl`),且**除以 100 取至小數 3 位後仍大於 0**(即不得為 0、負數,或小於 0.05);`null`、空陣列或未給為預設 1 ~ 10(%) | 無效即 throw `invalid opt.thsTp: must be a non-empty array of positive numbers that stay positive after rounding`(`thsSl` 同式;不含輸入值),先於建立 `fdData` 與載入數據。檢測之口徑同 `w-trade-backtest` 之 `settings.rTakeProfit`、`settings.rStopLoss`(須為正數)與本套件實際取用之值(`round(候選 / 100, 3)`),故通過者滿足回測套件對 `settings.rTakeProfit`、`settings.rStopLoss` 之檢測,不會在求解途中(建夾之後)才因此拋錯 |

- `thNumTrade`、`thRWin`、`thREquivalentCumuProfitOrLossFinalNormYear` 為入庫之篩選門檻(不影響下單金額),維持無效時改用預設(1、0.5、0.15),不拋錯.
- 數字字串之候選(例:`'3'`)轉為數值落地(`solve.thsTp` 為 `[3]` 而非 `['3']`);候選為數字者與既有逐位相同.

### 求解之效能(重複評估之記憶、覆寫前比較之下界、預建之序列提供者 `opt.provideData`)
同一次 `estimKeys`(及經 `opt` 原樣傳遞之 `estimPicks`／`estimComps`／`estimFinder`)之內:

- **重複之設計變數組不再評估**:最佳化函數送入之設計變數組(各元素皆為數值之陣列)以其精確值為鍵記憶評估結果(只在該次呼叫內).重複之組未達入庫三門檻者,或達門檻而本次已知其策略檔之等效年化不低於其值者(覆寫前之比較必不覆寫),直接回傳評估核心之適應值(與重新評估所得相同),不再呼叫評估核心、不存檔前重跑、不讀寫策略檔,日誌照記(序號為該次評估之序號);其餘重複之組照常評估.前提為評估核心是策略之決定性函數(同一策略恆得同一摘要),且不改寫傳入之 `strategy`;注入之 `funRunStrategyCustom` 若帶隨機或依呼叫次數而變,重複之組不會重新評估;若就地改寫傳入之 `strategy`(如改 `settings` 之口徑),覆寫前比較之下界可能以改寫後之口徑判斷而不覆寫.
- **覆寫前比較之下界**:本次已讀過(身分與口徑皆同)或寫過同檔名之策略(寫過者以實際寫出內容之值為準),且所知之等效年化不低於新值時,不再讀檔即判為不覆寫.同一資料夾之他寫入者(另一求解行程)只寫入較佳者時(同一基礎單位與時間口徑),結果與每次讀檔相同(所知之值皆為策略檔內之值,評估核心與存檔前重跑之等效年化不同者亦同);他寫入者於本次呼叫期間寫入較低之值、刪除或改壞策略檔、以雜湊碰撞之 `keys` 寫同檔名,或讀檔遇暫時性錯誤時,本次可能略過重讀所會產生之寫入或錯誤(`E_PARSE`、`hash collision`、讀檔失敗之 reject).
- **存檔前重跑以重跑之結果決定是否入庫**(`opt.useRunStrategyBeforeSave`):評估核心之成績只用來略過重跑——未達入庫三門檻,或同名檔已有等效年化不低於其值之策略者,不重跑亦不寫檔(故評估核心低估之策略不入庫).重跑結束後以其摘要重算檔名與三門檻,未達門檻者不寫檔;與同名檔之優劣比較一律用重跑之等效年化,不論檔名是否改變.
- **寫出與判斷同源**:寫入策略檔前,欲寫入之摘要(有存檔前重跑者為重跑所得,無重跑者為評估核心所得)先轉為寫出後讀回之內容(序列化一次),檔名、三門檻、衍生欄位(`fitness`、`numTrade`、`levelNumTrade`、`tkid`)與優劣比較皆由它而來,故策略檔內之值即判斷所用之值.摘要為字串與有限數值之一般物件者,結果與直接讀原物件相同.
- **寫入前重做比較**:重跑結束後,於同一段同步程式內重讀同名檔、比較、寫入,故重跑期間他寫入者(同一行程之另一次呼叫、worker 執行緒或另一行程)寫入之較佳策略不會被覆寫.**剩餘之間隙**:「重讀同名檔」至「暫存檔改名完成」之間,**另一執行緒或行程**恰於此時寫入同名檔者仍可能被覆寫(同一執行緒內之他次呼叫不會插入;改名遇占用而重試時此間隙延長);本套件不以檔案鎖排除之,須完全避免者使各寫入者用不同之 `fdData`.
- **只在需要時取**:`solve.timeSolved` 於要寫入策略檔時才以 `ott()` 取得(仍為 `solve` 之末鍵);`useShowLog` 之日誌摘要只在其為真值時組成.
- **`opt` 每鍵只讀一次**:一次 `estimKeys` 內 `opt` 之各鍵只讀取一次,傳給最佳化函數者之鍵同 `{ ...opt }`、值為讀得者.
- 重複評估之記憶、比較之下界、只在需要時取與 `opt` 之讀取方式,皆不改策略檔、回傳值與日誌(`solve.timeSolved` 之值為寫檔之當下).
- **求解耗時隨 key 數增加**:評估次數與單次評估之條件數同時增加.以 5、10、20 個 key 量測,使用局部搜尋者(各演算法之預設)「評估次數 × key 數」於 key 數每加倍時約為 3.5～4.5 倍,即約隨 key 數之平方或略高成長;不使用者(`LocalSearchMethod: 'None'`)評估次數大致不變,約成正比.key 多時宜先縮小族群數與 `NContiguous` 試算.

| 選項 | 形狀 | 行為 |
|---|---|---|
| `provideData` | 預建之序列提供者物件(介面同 `w-data-tdprovide`:有 `buildGetTimeSeriesByTimeRange(timeStart, timeEnd)`,回傳或 resolve 序列查詢函數);預設 `null` | 給予時以之(`this` 為該提供者)取本次時間窗之序列查詢函數,不再由 `fdOhlc`、`fdParam` 建立提供者與讀檔;同一行程內多次求解共用同一提供者時,序列檔只讀一次(`w-data-tdprovide` 依時間窗快取),各次之時間窗仍由 `timeStart`、`timeEnd` 決定.**提供者之資料須與 `fdOhlc`、`fdParam` 一致且求解期間不變,由呼叫端負責**(本套件不檢查);`w-data-tdprovide` 之提供者會快取已讀之序列,序列檔更新後須另建提供者;`fdOhlc`、`fdParam` 仍須為非空字串.**只用於取序列,不用於列舉指標 key**:`estimPicks`、`estimComps`、`estimFinder` 仍由 `fdParam` 列出可選之 key,故給予時 `fdParam` 亦須為有效之資料夾.非物件(陣列、函數、`Map`、原始值等)、無此函數或讀取拋錯即 throw `invalid opt.provideData: must be an object whose buildGetTimeSeriesByTimeRange returns a function`(不含輸入值),先於建立 `fdData` 與載入數據;其回傳非函數時 throw 同訊息(於建立 `fdData` 之後、求解之前,不寫策略檔);建構函數拋錯原樣上拋.給予時本套件不檢 `timeStart`、`timeEnd` 之格式,由該提供者決定收拒 |

```js
import dataProvide from 'w-data-tdprovide'
let provideData = dataProvide(fdOhlc, fdParam) //每個行程建一次
for (let i = 0; i < 10; i++) {
    await wts.estimFinder(ott, name, symbol, interval, fdOhlc, fdParam, fdData, { comps: '1,0,0', provideData }) //策略檔與未給provideData者相同
}
```

共用提供者時,每個不同之時間窗各留一份過濾後之序列於其快取,不會自行釋放:以大量不同時間窗重複求解者(例:滾動時間窗),定期呼叫 `provideData.clear()`(其後之求解會重新讀檔;見 `w-data-tdprovide` 之〈快取與記憶體〉).

### 可重現之隨機取值(`opt.random`)
`estimFinder`、`estimComps`(及經 `opt` 原樣傳遞至 `estimKeys` 之最佳化函數)可另給 `random`,與 `w-optimization` 之 `opt.random` 同名同契約(產生 [0,1) 之函數,回傳值不檢):

| 選項 | 形狀 | 行為 |
|---|---|---|
| `random` | 函數;預設 `null` | 給予時,本次呼叫之隨機取值依序只經它:①`estimFinder` 未給 `opt.mode` 時之方向(`random() < 0.5` 為 `'long'`);②`estimFinder` 未給 `opt.comps` 時之組成(18 種之第 `floor(random() * 18)` 種);③挑 key,依一般、指數、成交量類之序,各類以部分 Fisher–Yates 不重複取樣(第 i 步與第 `i + floor(random() * (候選數 − i))` 個互換;只剩一個候選之步不呼叫);④原樣交給最佳化函數(其隨機取值只經它).候選之 key 先依字碼單元(UTF-16)排序,故同一輸入與同一 `random` 序列之策略檔、回傳值與日誌逐位相同,不隨檔案系統列舉檔案之順序而異(`solve.timeSolved`、`summary.timeTest` 為當下時刻除外;寫策略檔之暫存檔名仍各耗用一次 `Math.random`,不影響結果).`undefined`、`null` 為未給,同既有(`Math.random`、lodash `sample`、wsemi `randomIntsNdpRange`,取值之次序不變).給了而非函數(含 `false`、`0`、`''` 等假值)即 throw `invalid opt.random: must be a function`(不含輸入值),先於任何取值、建立 `fdData` 與載入數據.`random` 須為 `opt` 之自有可列舉屬性(繼承或不可列舉者,選多空、選組成與挑 key 會用到而最佳化函數收不到) |

```js
import pseudoRandom from 'wsemi/src/pseudoRandom.mjs'
await wts.estimFinder(ott, name, symbol, interval, fdOhlc, fdParam, fdData, { random: pseudoRandom(123, true) }) //同一輸入與同一種子之策略檔逐位相同(時刻欄除外)
```

### 預設值與 K 線週期
`interval` 只作標籤(K 線序列之 key、`tid` 之縮寫、檔名雜湊),本套件之預設值皆**與 K 線週期無關**,係依 4hr 策略庫之規模所訂:

| 選項 | 預設 | 不同週期時宜檢視 |
|---|---|---|
| `thsTp`／`thsSl` | 1 ~ 10(%)(給了須為有效候選,見上節) | 較長週期(例:日線)之單根漲跌幅較大,小止盈止損常於同一根同時觸及(回測依其規則判先後),入庫者易貼上限;宜另給較寬之候選 |
| `thNumTrade` | 1 | 較長週期之訓練期根數少、交易次數少;門檻宜依根數調整 |
| `thRWin`／`thREquivalentCumuProfitOrLossFinalNormYear` | 0.5／0.15 | 與週期無直接關係(等效年化已年化) |
| `thsCond` | -2 ~ 2、步長 0.1 | 因子之尺度隨週期或正規化方式不同時,宜檢視其分布後給格點(範圍與步長) |
| `levelNumTradeBounds` | 預設級距(1 ~ 5、6 ~ 9、10 ~ 24、…、≥ 5000) | 較長週期之交易次數少,高級距到不了、低級距過粗;宜給較細之下界(例:`[1, 3, 6, 10, 20, 40]`) |
| `intervalSec`／`timeBasis` | 不附加(等同 `'open'`) | 以開盤時刻標籤計持倉天數與回測天數,較長週期之偏差較大(例:日線之持倉天數多算 1 日、回測天數少算末根);需依實際時點計者給 `timeBasis: 'span'` 與 `intervalSec` |

## Breaking changes
- Relative `fdData`, `fdOhlc` and `fdParam` are taken from the working directory at the call (after 2.0.101). `estimKeys`, `estimPicks`, `estimComps` and `estimFinder` are affected, and only when `process.chdir` is called before they finish.
  - Before: strategy files found after the change were written to, and compared with, the folder of the same name under the new working directory; with an asynchronous filter function, `estimPicks` also read the series there.
  - Now: the folders under the working directory at the call are used until the call finishes.
  - What to do: nothing. Absolute paths, and calls without `process.chdir`, behave as before.
- What is written to a strategy file and what is judged are now the same (after 2.0.100). `estimKeys`, `estimPicks`, `estimComps` and `estimFinder` are affected. Before a strategy is written, the `summary` returned by the evaluation function (or by the rerun, with `opt.useRunStrategyBeforeSave: true`) is converted to JSON and read back once. The three thresholds, the file name, `fitness`, `numTrade`, `levelNumTrade`, `tkid` and the comparison with the saved strategy of the same name all use that content.
  - Before, they used the object in memory. A `summary` whose values change when it is written (for example one with a `toJSON` method or a getter) could pass a threshold with a value that is not in the file, or replace a better strategy with a worse one.
  - Nothing changes for a `summary` that is a plain object of strings and finite numbers, such as the one from `runStrategy`: the files are the same byte for byte.
  - A `summary` that cannot be converted to JSON (for example one with a `BigInt`) rejects with `invalid fdData: must allow writing strategy files` as soon as its strategy is a candidate for saving. Before, the call rejected only when the file was about to be written, so such a result was skipped without an error when it was not better than the saved one.
  - What to do: return a plain object from `opt.funRunStrategyCustom` and `opt.funRunStrategyCustomBeforeSave`.
- `opt.funRunStrategyCustom` and `opt.funRunStrategyCustomBeforeSave` reject with `invalid opt.<name>: must be a function` when they are given but are not functions (after 2.0.100), before any data is loaded and before `fdData` is created. `opt.funRunStrategyCustomBeforeSave` is checked even when `opt.useRunStrategyBeforeSave` is not `true`. Before, a value such as `[]` or `'x'` was ignored and `runStrategy` was used, so the search did not use the function you meant. What to do: pass a function, or leave the option out (`undefined` or `null`).
- `timeStart` and `timeEnd` in a wrong format (for example `'2025-01-01'`) are rejected before `fdData` is created (after 2.0.100). The message is unchanged (`invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss`), and so is what is accepted. Before, an empty `fdData` folder was left behind. When `opt.provideData` is given, this package does not check the format: that provider decides what it accepts, as before. What to do: nothing, unless your code relies on the folder being there after a rejected call.
- `estimKeys` also rejects `keys` whose separator `' ║ '` appears only after the name of the coin and the interval have been removed and the key has been shortened for `tid` (after 2.0.100). For example, with `name` `'btc'` the key `'a ║btc_ b'` becomes `'a ║ b'`. The message is the same: `invalid keys: must not contain the separator ' ║ '`. Before, such a strategy was saved, but the `ps` that `readStrategies` returns did not match the keys. Keys without `║` are not affected, unless `name` or `interval` starts with a space (removing it can then break the separator). What to do: rename the file in `fdParam`, or remove the space.
- `readStrategies` removes `.json` only from the end of a file name (after 2.0.100). This matters only for old file names that hold the `tid`: before, every `.json` in the name was removed, so a key such as `signal.json.v2` came back as `signal.v2` in `tid` and `ps`. What to do: nothing, unless your code corrects these names itself.
- With `opt.useShowLog`, the lines about overwriting a strategy file (a worse result, a different base unit or a different time basis) are printed after the file has been written (after 2.0.100). Before, they were printed first, so a failed write was logged as an overwrite. What to do: nothing, unless your code treats such a line as a sign that a write is about to start.
- With `opt.useRunStrategyBeforeSave: true`, the rerun now decides whether a strategy is saved (after 2.0.99). `estimKeys`, `estimPicks`, `estimComps` and `estimFinder` are affected. Nothing changes when the evaluation function and the rerun return the same result.
  - Thresholds: after the rerun, `opt.thNumTrade`, `opt.thRWin` and `opt.thREquivalentCumuProfitOrLossFinalNormYear` are checked again with the summary of the rerun, and a strategy that fails one of them is not saved. Before, only the evaluation function was checked, so a file could hold a strategy below the thresholds.
  - Comparison with the saved strategy of the same name: it always uses the equivalent annual return of the rerun. Before, the result of the evaluation function was used unless the file name changed, so a worse strategy could replace a better one.
  - Log: with `opt.useShowLog`, the line about overwriting shows the return of the rerun and is printed only when the file is really overwritten.
  - Fitness: the optimizer always receives the fitness of the evaluation function. Before, an evaluation that was rerun returned the fitness of the rerun, so the same design variables could get two different values. The saved file still holds the fitness of the rerun.
  - What to do: do not expect a file for every evaluation that meets the thresholds. If too few strategies are saved, make the evaluation function closer to the rerun, or lower the thresholds. Files written by earlier versions are not checked again; to clean them up, compare the `summary` in each file with your thresholds.
- `estimPicks`, `estimComps` and `estimFinder` now sort the indicator keys by UTF-16 code unit before they are filtered and picked (after 2.0.99), so the same `opt.random` gives the same result on every file system. Before, the order was the one that `w-data-tdprovide` returned. From 1.0.94 on, that package sorts the keys in the same way, so nothing changes if you already used 1.0.94 or later. With 1.0.93 or earlier, it was the order in which the file system lists the files: on Windows (NTFS), the result of a given seed changes when the names in `fdParam` mix upper and lower case, or have `_` in one name where another name has a letter, and a `funPickKeys` or `opt.funFilterKeys*` function that picks by position may get a different key. What to do: pick by name rather than by position, and do not compare the result of a seed with one that was made with `w-data-tdprovide` 1.0.93 or earlier.
- `comps` of `estimComps` (and `opt.comps` of `estimFinder`) must have exactly three parts between the commas (after 2.0.99). Before, empty parts were dropped, so `'2,,1,0'` and `'2,1,0,'` were read as `'2,1,0'`; they are now rejected with `invalid comps: must be a string 'a,b,c' of three counts`. What to do: remove the extra comma. A count can now be any safe integer of 0 or more (before, a count above 4294967295 was rejected); a count larger than the number of keys of its class still takes all of them.
- `estimKeys` rejects a key that contains the separator `' ║ '`, or that ends with `' ║'`, with `invalid keys: must not contain the separator ' ║ '` before any data is loaded (after 2.0.99). Before, such a key was saved, but `readStrategies` split it into several parts. What to do: rename the file in `fdParam`.
- `readStrategies` splits `tid` and the old file names exactly at the separator (after 2.0.99): spaces at the ends of a part and empty parts are kept. Before, they were removed, so `ps` could differ from the keys. Names without such spaces or empty parts give the same result as before.
- `w-trade-backtest/src/buildBaseUnitNotional.mjs` is now imported when this package is loaded (after 2.0.99). Before, it was loaded only when `opt.unit` or a saved `settings.unit` was used, and the error `opt.unit requires w-trade-backtest >= 1.1.40 …` was thrown when the file was missing. With such an old version, loading this package now fails. What to do: install the version of `w-trade-backtest` required in `package.json`.
- Options that decide what is searched are no longer replaced by a random or default value when they are given but invalid (after 2.0.96). What to do: pass a valid value, or leave the option out (`undefined` or `null`) to keep the random or default choice.
  - `estimFinder`: `opt.mode`, `opt.timeStart`, `opt.timeEnd` and `opt.comps` now reject with the messages of `estimComps` (`invalid mode: …`, `invalid timeStart: …`, `invalid timeEnd: …`, `invalid comps: …`). An empty string is invalid too. Before, `mode: 5` searched a random direction, and a `Date` object given as `timeStart` or `timeEnd` searched the default period.
  - `estimComps` (and `opt.comps` of `estimFinder`): each of the three counts must be an integer of 0 or more. Before, `'x,1,0'` and `'-2,1,0'` counted as 0 and `'2.6,1,0'` was rounded. A count larger than the number of keys of its class still takes all keys of that class.
  - `estimPicks`, `estimComps` and `estimFinder`: `opt.funFilterKeysNorm`, `opt.funFilterKeysIndex` and `opt.funFilterKeysVolumn` reject with `invalid opt.<name>: must be a function`. Before, an array given there was ignored and all keys were used.
- `estimFinder`、`estimComps` 之 `opt.random`:原只經 `opt` 原樣傳遞給最佳化函數(方向、組成與挑 key 仍用 `Math.random`、lodash `sample`、wsemi `randomIntsNdpRange`),現亦驅動方向(未給 `opt.mode` 時)、組成(未給 `opt.comps` 時)與挑 key(見〈可重現之隨機取值〉),故給了 `random` 而有隨機取值者,其取值之序列與結果與前版不同(各類之候選只剩一個者不取值,不受影響);給了而非函數(如 `false`、`0`)原於載入數據之後由最佳化函數拒收,現於入口即 throw `invalid opt.random: must be a function`(訊息相同;原為以字串 reject 且已建立 `fdData`,現為 `Error` 且不建立 `fdData`).未給 `random` 者不受影響.
- `estimKeys` 之 `opt.thsTp`、`opt.thsSl`:給了而無效(非陣列、空陣列、元素非有效數字、0、負數、除以 100 取至小數 3 位後為 0)原靜默改用預設或於求解途中才拋錯,現於選項解析時即 throw(先於建立 `fdData` 與載入數據;空陣列其後改為未給,見下);數字字串之候選原樣落地於 `solve.thsTp`、`solve.thsSl`,現轉為數值.未給、`null`、`undefined` 與有效之數字候選不受影響.
- 同 `tkid` 已有策略檔時,覆寫前另比對舊檔之 `keys`(舊檔有 `keys` 者);縮寫後 `tid` 相同而 `keys` 不同者原會以等效年化互相覆寫,現 throw `hash collision`.
- An empty array given as `opt.thsTp`, `opt.thsSl`, `opt.thsCond` or `opt.levelNumTradeBounds` (also in `calcLevelNumTrade` and `genStrategyFileName`) now means "not given", the same as `null`, and the default is used. Previously it was rejected as invalid. What to do: nothing, unless your code relied on the rejection.
- Error messages of rejected arguments no longer contain the given value. Compare the new fixed text if your code matches these messages: `invalid <name>: must be a non-empty string` (`name`, `symbol`, `interval`, `fdOhlc`, `fdParam`, `timeStart`, `timeEnd`, `fdData`; previously `invalid <name>[<value>]`), `invalid mode: must be 'long' or 'short'`, `invalid keys: must be a non-empty array`, `invalid comps: must be a string 'a,b,c' of three counts` (previously `invalid comps[<value>]` or `comps[<value>]非預期`), `invalid numTrade: must be a number` (previously `numTrade[<value>] is not a number`), and `hash collision: the existing strategy file has different keys` or `hash collision: the existing strategy file has a different tkid, name or interval` (previously with the file name, `tkid`, `name` and `interval`). The line `invalid fd[…]` that `readStrategies` prints is unchanged.
- With `opt.useRunStrategyBeforeSave`, `estimKeys` now reads the strategy file of the same name again after the rerun and compares again right before it writes, so a better strategy that another writer saved during the rerun is no longer overwritten. A file that became unreadable, or whose `keys` differ, during the rerun now makes the call reject. The `useShowLog` lines about overwriting are printed after the rerun instead of before it. When no other writer changes the folder, the strategy files are the same as before.
- 相依之 `w-trade-backtest` 須 ≥ 1.1.43(`src/barTime.mjs`),`package.json` 之下限已同步.
- `estimKeys` (and `estimPicks`, `estimComps`, `estimFinder`): if `fdData` cannot be created, or exists and is not a folder, the call now rejects with `invalid fdData: must allow creating the folder` before the time series are loaded. Previously the failure was ignored and the search ran without saving anything.
- A strategy folder that is itself a link to a folder (symbolic link, junction or volume mount point) is rejected: `estimKeys`, `estimPicks`, `estimComps` and `estimFinder` reject with `invalid fdData: must not be a link to a folder` before any data is loaded, and `readStrategies` throws `invalid fd: must not be a link to a folder`. Previously the search wrote through the link while `readStrategies` returned an empty array for it. Links higher up in the path are not affected. When the state of the folder itself, or of the folder that a link points to, cannot be read (no permission, in use by another process, too many open files), these functions cannot tell whether it is a link to a folder, so they fail with `failed to read the strategy folder` (`err.code` is the system code) and nothing is written. The search reads the state of the path itself first, so this also applies when the path is a file or does not exist yet, and no folder is created; the previous version either reported such a folder as a link or went on as if it were not one.
- `readStrategies` now throws an `Error` with the message `failed to read the strategy folder` when the state of the folder cannot be read, the folder cannot be listed, or the content of a strategy file that it has to read cannot be read (no permission, in use by another process, too many open files). The message contains no path, and `err.code` is the system code, such as `EPERM`, `EBUSY` or `EMFILE`, when the system reported one; it can be missing when a state check fails while the folder is being listed, so test the message rather than the code. Previously it returned an empty array, skipped the file, or set `data` to `null` (a folder that could not be listed already threw, but with other messages), so code that rebuilds other files from the returned list could lose the missing part. What to do: catch the error and call it again later, and do not treat a failed call as an empty folder. Unchanged: a path that does not exist (also a link that leads back to itself) or is a file still gives an empty array, a file that is not valid JSON is still skipped (or has `data: null`), and so is a file that was deleted after the folder was listed. An `fd` that is not a usable path gives an empty array whatever its type is; previously a symbol, or an object that cannot be turned into text, made the call throw a `TypeError`.
- An existing strategy file that cannot be read or compared is no longer overwritten: the call rejects with `invalid fdData: must allow reading existing strategy files` and the search stops. This covers read errors (`err.code` is the system code, such as `EBUSY`, `EPERM`, `EACCES` or `EISDIR`, or `E_READ` if there is none), and content that is not a JSON object or, when the results have to be compared, whose `summary.rEquivalentCumuProfitOrLossFinalNormYear` is not a percentage string (`err.code` is `E_PARSE`; an empty string, meaning no trades, is still compared). Previously such a file was overwritten, even by a worse result; remove or repair it to continue.
- The same rejection (`err.code` is `E_PARSE`) applies when the stored settings of an existing strategy file cannot be interpreted: `settings` is missing or not an object, `settings.unit` is present (not `null`) but invalid, `settings.timeBasis` is present (not `null`) and is neither `'open'` nor `'span'`, or it is `'span'` without a positive integer `settings.intervalSec`. Previously such a file was treated as having a different base unit or time basis and was overwritten (or, with no `settings` at all, compared as an ordinary file). A file whose base-unit or time-basis settings can be interpreted but differ from the current run is still overwritten without comparing results.
- A strategy file that cannot be written (including a summary that cannot be serialised to JSON) now rejects the call with `invalid fdData: must allow writing strategy files`, and the search stops at that point. Previously the failure was ignored and the search continued. For system errors (such as `EACCES`, `EPERM` or `ENOSPC`) the code is set on `err.code`; these two messages contain no paths.
- Strategy files are written to a temporary file in the same folder (`<file>.<pid>-<time>-<random>.tmp`) and then renamed over the target, so a failed or interrupted write leaves the existing file unchanged. A temporary file is visible while a write is in progress and can remain if the process is killed; `readStrategies` skips these files, and other code that lists the folder should do the same. If the rename is blocked because another process has the target open (Windows), it is retried up to 10 times (about 2.75 s in total) before the call rejects. A strategy file that is itself a symbolic link is rejected as a write target: when a result has to be written over it (a better result, a different base unit or time basis, or a link that points to nothing), the call rejects with `invalid fdData: must allow writing strategy files` (without `err.code`), and neither the link nor the file it points to is changed. The existing file is still read through the link for the comparison, so a result that is not better is skipped without an error. This is the behaviour of `fsWriteTextAtomic` in `wsemi` 1.9.91 and later, which this package requires (earlier `wsemi` replaced the link). Each write also draws one value from `Math.random` for the temporary file name, so a search reproduced by replacing `Math.random` (instead of passing `random` to the optimiser) follows a different sequence after the first write.
- `fdData` containing a NUL character is rejected with `invalid fdData: must not contain a NUL character`. Previously nothing was saved and no error identified `fdData`.
- `nowTpeStr` and `nowTpeStrp` (`w-trade-solve/src/ott.mjs`) now return Taipei time on any host time zone. Previously, if the current Taipei wall-clock time fell in a time that the host zone skips (a daylight-saving gap, or a skipped day), the string was ahead by that gap (30 minutes, 1 hour or 1 day). (`src/ott.mjs` has since been removed, see the next item.)
- `src/ott.mjs` has been removed. Import the same functions from `w-trade-backtest/src/ott.mjs` instead (default export `ott`; named exports `ott`, `nowTpeStr`, `nowTpeStrp` and the new `buildOtt(timeZone)`), and list `w-trade-backtest` (≥ 1.1.71) in your own `package.json` if you import it directly. `package.json` of this package now requires `w-trade-backtest` ≥ 1.1.71 and `wsemi` ≥ 1.9.99. For Taipei labels without an offset (`'YYYY-MM-DD'`, `'YYYY-MM-DDTHH:mm:ss'`, with or without `.SSS`), epoch milliseconds, `Date` objects and the current time, from 1980 to 2099, the new `ott` gives the same results as the old one did on a Taipei host, and the values of the returned object (`format()`, `valueOf()`, `utc()`) are now the same on any host time zone: `ott()`, `ott(input)` and `solve.timeSolved` are no longer shifted when the Taipei wall-clock time falls in a host daylight-saving gap or overlap (dayjs arithmetic on the returned object keeps the limits described in `w-trade-backtest`). Other inputs differ: a string with an offset (`'Z'`, `'±HH:mm'`) is now that instant; a date that does not exist (such as `'2025-02-30T00:00:00'`) and other formats (such as `'2025-01-01 00:00:00'`) now give an invalid object instead of being rolled over or parsed loosely; years 0000 to 0099 are no longer read as 19xx. `offsetName()` of the returned object is now the host zone's name (such as `'UTC'`) instead of `'GMT+8'`. The full rules, including those for historical Taipei daylight saving time and the limits of dayjs arithmetic, are in the README of `w-trade-backtest`.
- With `w-trade-backtest` ≥ 1.1.71, the backtest days (`summary.btDays`) and, for `timeBasis: 'span'`, the holding days are computed from the two time labels instead of through `ott`. For Taipei labels from 1980 on a Taipei or UTC host the results are unchanged. They can differ for labels in historical Taipei daylight saving time (for example `btDays` from `'1974-04-01T00:00:00'` to `'1974-04-02T00:00:00'` is now 1 instead of 0) and for results that had been computed on a host with daylight saving time. Annual equivalent returns derived from them change accordingly. `estimKeys` still compares a new result with the figure stored in an existing strategy file, so recompute such files if they were produced from affected data.
- With `w-trade-backtest` ≥ 1.1.71, `buildStrategyFastSession` no longer takes `ott`: a custom core (`funRunStrategyCustom`／`funRunStrategyCustomBeforeSave`) that calls `buildStrategyFastSession(ott, opt)` must call `buildStrategyFastSession(opt)` instead (the old call throws `invalid opt: must be an object`). `estimKeys` still takes `ott` and still passes `{ ott, strategy, funGetSeries }` to custom cores.
- Within one `estimKeys` call, a design-variable set that has already been evaluated is not evaluated again when the existing code would not write a strategy file for it (it fails the three saving thresholds, or the result already known for its strategy file is at least as good). Its earlier core fitness is returned, which is the value a new evaluation would give. Strategy files, return values and log lines are unchanged, but `opt.funRunStrategyCustom` is now called once per distinct design-variable set (plus re-evaluations of repeated sets that may still be written) instead of once per evaluation. A custom core whose result is random or depends on how often it is called no longer sees repeated sets.
- Before overwriting, `estimKeys` no longer re-reads a strategy file whose result it already knows in the same call (read with the same identity and settings, or written by this call) when the new result is not better. This gives the same result as re-reading as long as every other process writing to the same folder only writes better results with the same base unit and time basis. If another process writes a worse result, deletes the file or makes it unreadable during the call, the call can now skip a write or an error that re-reading would have produced.
- `solve.timeSolved` is now taken when the strategy file is written, not when the result was evaluated, so `estimKeys` calls `ott()` once per write instead of once per evaluation (with a custom core, an `ott` that cannot return the current time now fails at the first write rather than at the first evaluation). With `useShowLog` not set, the summary fields used only for the log are no longer read.

規則與測試表見 `sgud/rule/rulebook.md`.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-trade-solve/global.html).
