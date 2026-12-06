//前後對拍之單一情境執行(由test/tools/abSolve.mjs以子行程呼叫, 不是測試檔)
//  node test/tools/abSolveSide.mjs <src夾> <執行夾> <資料夾> <情境名> [provide]
//  於<執行夾>/<情境名>/下產出: st/(策略夾)、ret.txt(各次呼叫之回傳值)、log.txt(console之各行); 統計(不參與比對)寫<執行夾>/../stats-<情境名>.json
//  亂數: 先以固定種子取代Math.random(先於任何套件載入, lodash於載入時即取用), 最佳化函數之亂數另以opt.random固定(未給opt.random之情境用wsemi之random, 其以載入當下時間為種子, 故載入期間凍結Date, 載入後還原)
//  Math.random之取值次數記於ret.txt之末行(參與比對: 未給opt.random時亂數之耗用次數須相同)
//  provide: 各次呼叫皆給同一個opt.provideData(以資料夾建立之w-data-tdprovide)
import fs from 'fs'
import path from 'path'
import util from 'util'
import { pathToFileURL } from 'url'

let [fdSrc, fdRun, fdData, scene, mode] = process.argv.slice(2)

//mulberry32, 固定亂數
let mulberry32 = (a) => () => {
    a |= 0
    a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
}
let rngMath = mulberry32(20261206)
let nMathRandom = 0
Math.random = () => {
    nMathRandom++
    return rngMath()
}

//載入期間凍結Date(wsemi之random以載入當下時間為種子), 載入後還原
let RealDate = Date
class FrozenDate extends RealDate {
    constructor(...args) {
        if (args.length === 0) {
            super(Date.UTC(2020, 0, 1))
        }
        else {
            super(...args)
        }
    }

    static now() {
        return Date.UTC(2020, 0, 1)
    }
}
globalThis.Date = FrozenDate

let load = async (fp) => (await import(pathToFileURL(path.resolve(fp)).href)).default
let estimKeys = await load(path.resolve(fdSrc, 'estimKeys.mjs'))
let estimFinder = await load(path.resolve(fdSrc, 'estimFinder.mjs'))
let ott = (await import('w-trade-backtest/src/ott.mjs')).default
let buildStrategyFastSession = (await import('w-trade-backtest/src/buildStrategyFastSession.mjs')).default
let dataProvide = (await import('w-data-tdprovide')).default
globalThis.Date = RealDate

let fdOhlc = path.resolve(fdData, 'data-ohlc')
let fdParam = path.resolve(fdData, 'data-param')
let arrOhlc = JSON.parse(fs.readFileSync(path.resolve(fdOhlc, 'btc_price_4hr.json'), 'utf8'))
let timeStart = arrOhlc[0].time
let timeEnd = arrOhlc[arrOhlc.length - 1].time
let K1 = ['btc_4hr_ma_1day']
let K2 = ['btc_4hr_ma_1day', 'btc_4hr_ma_2day']
let K3 = ['btc_4hr_ma_1day', 'btc_4hr_ma_2day', 'btc_4hr_ma_3day']

let fdScene = path.resolve(fdRun, scene)
let fdSt = path.resolve(fdScene, 'st')
fs.mkdirSync(fdScene, { recursive: true })

//stats, 計數(不參與比對): 自訂評估核心、存檔前重跑、ott()取現在、策略檔讀寫之次數
let stats = { core: 0, save: 0, ottNow: 0, read: 0, write: 0 }
let ottCnt = (input) => {
    if (input === undefined || input === null) {
        stats.ottNow++
    }
    return ott(input)
}
let isStFile = (p) => {
    let a = path.resolve(String(p)).toLowerCase()
    return a.startsWith(fdSt.toLowerCase() + path.sep) && a.endsWith('.json')
}
let readOrig = fs.readFileSync
let renameOrig = fs.renameSync
fs.readFileSync = function (p, ...args) {
    if (isStFile(p)) {
        stats.read++
    }
    return readOrig.call(this, p, ...args)
}
fs.renameSync = function (a, b, ...args) {
    if (isStFile(b)) {
        stats.write++
    }
    return renameOrig.call(this, a, b, ...args)
}

//logs, rets
let logs = []
let ser = (v) => util.inspect(v, { depth: Infinity, maxArrayLength: Infinity, maxStringLength: Infinity, breakLength: Infinity })
for (let k of ['log', 'warn', 'error', 'info']) {
    console[k] = (...args) => {
        logs.push(`${k} ${args.map((a) => typeof a === 'string' ? a : ser(a)).join(' ')}`)
    }
}
let rets = []

let pv = mode === 'provide' ? dataProvide(fdOhlc, fdParam) : null
let withPv = (o) => pv === null ? o : { ...o, provideData: pv }

//loose, 放寬三門檻使多數組合入庫
let loose = { thNumTrade: 1, thRWin: 0, thREquivalentCumuProfitOrLossFinalNormYear: -1e9 }

//solve, 呼叫estimKeys一次(random以seed固定)
let solve = async (keys, md, opt, seed) => {
    let m = await estimKeys(ottCnt, 'btc', 'BTCUSDT', '4hr', fdOhlc, fdParam, timeStart, timeEnd, md, keys, fdSt, withPv({ random: mulberry32(seed), ...opt }))
    rets.push(ser(m))
}

//fastCore, 加速評估核心(buildStrategyFastSession), 依組合鍵快取session
let sessions = new Map()
let fastCore = async ({ strategy, funGetSeries }) => {
    stats.core++
    let sk = strategy.conds.map((c) => c.key).join(',')
    let s = sessions.get(sk)
    if (!s) {
        let serieses = {}
        for (let c of strategy.conds) {
            serieses[c.key] = await funGetSeries(c.key)
        }
        s = buildStrategyFastSession({ arrOhlc: await funGetSeries(strategy.keyOhlc), mode: strategy.mode, serieses })
        sessions.set(sk, s)
    }
    return { summary: s.evaluate({ conds: strategy.conds, tp: strategy.settings.rTakeProfit, sl: strategy.settings.rStopLoss, settings: strategy.settings }) }
}

//synth, 以條件與設定決定性合成摘要之替身核心(級距與等效年化隨參數而異); bias使存檔前重跑之值與評估核心不同(跨級距換檔名)
let synth = (tag, bias) => async ({ strategy }) => {
    stats[tag]++
    let h = 0
    for (let c of strategy.conds) {
        h = (h * 31 + Math.round((c.th + 5) * 1000) + (c.sym === '>' ? 7 : 3)) % 1000003
    }
    h = (h * 31 + Math.round(strategy.settings.rTakeProfit * 1000) + Math.round(strategy.settings.rStopLoss * 1000) * 13) % 1000003
    let numTrade = 4 + (h % 40) + bias * (h % 3 === 0 ? 20 : 0)
    let rEq = ((h % 6000) / 100 - 10 - bias * (h % 5)).toFixed(2)
    let rWin = (40 + (h % 55)).toFixed(2)
    return { summary: { numTrade, rWin: `${rWin}%`, uEquityFinal: 1000 + (h % 700) - 200, rEquivalentCumuProfitOrLossFinalNormYear: `${rEq}%`, rSharpe: (h % 300) / 100, rDrawdownMax: `${h % 50}.00%`, rTradeAllMax: `${h % 90}.00%`, rCumuProfitOrLossFinal: `${(h % 80) - 20}.00%`, rEquivalentCumuProfitOrLossFinal: `${(h % 70) - 10}.00%` } }
}

let scenes = {

    //RGA預設(官方回測, 最佳化與門檻皆用預設; 時間窗取前20根使舊版於單情境時限內完成, 含機器負載高時)
    'rga-default': async () => {
        let m = await estimKeys(ottCnt, 'btc', 'BTCUSDT', '4hr', fdOhlc, fdParam, timeStart, arrOhlc[19].time, 'long', K1, fdSt, withPv({ methodOml: 'RGA', useShowLog: true, random: mulberry32(1) }))
        rets.push(ser(m))
    },

    //加速核心+存檔前官方重跑(RGA)
    'rga-fast-rerun': async () => {
        await solve(K2, 'long', { methodOml: 'RGA', Np: 20, NContiguous: 20, ...loose, useShowLog: true, funRunStrategyCustom: fastCore, useRunStrategyBeforeSave: true }, 2)
    },

    //DE+格點模式(自訂門檻格點與交易次數級距), 做空
    'de-grid': async () => {
        await solve(K2, 'short', { methodOml: 'DE', Np: 12, NContiguous: 25, thsTp: [1, 2, 3], thsSl: [1, 2], thsCond: [-0.9, -0.5, 0, 0.5, 0.9], levelNumTradeBounds: [1, 3, 6, 10], ...loose, useShowLog: true }, 3)
    },

    //PSO+基礎單位+時間口徑'span'
    'pso-unit-span': async () => {
        await solve(K1, 'long', { methodOml: 'PSO', Np: 20, NContiguous: 25, uIni: 5000, unit: { rule: { stepSize: 0.001, minQty: 0.001, minNotional: 5, asOf: '2026-01-01T00:00:00' }, buffer: 0.1, units: 1 }, intervalSec: 14400, timeBasis: 'span', ...loose, useShowLog: true }, 4)
    },

    //同一資料夾連續兩次(不同亂數與演算法), 第二次與第一次之既有策略比較; 再以不同時間口徑覆寫(口徑警告日誌)
    'twice-then-basis': async () => {
        await solve(K2, 'long', { methodOml: 'PSO', Np: 16, NContiguous: 20, ...loose, useShowLog: true }, 5)
        await solve(K2, 'long', { methodOml: 'RGA', Np: 16, NContiguous: 20, ...loose, useShowLog: true }, 6)
        await solve(K2, 'long', { methodOml: 'PSO', Np: 16, NContiguous: 20, intervalSec: 14400, timeBasis: 'span', ...loose, useShowLog: true }, 7)
        await solve(K2, 'long', { methodOml: 'HS', NContiguous: 40, ...loose }, 8)
    },

    //存檔前重跑跨級距換檔名、新檔名已有較佳者放棄寫入(合成摘要之決定性替身核心)
    'rename-rerun': async () => {
        let o = { methodOml: 'RGA', Np: 24, NContiguous: 30, thsTp: [1, 2, 3, 4], thsSl: [1, 2, 3], ...loose, useShowLog: true, funRunStrategyCustom: synth('core', 0), funRunStrategyCustomBeforeSave: synth('save', 1), useRunStrategyBeforeSave: true }
        await solve(K2, 'long', o, 9)
        await solve(K2, 'long', o, 10)
    },

    //ACO(官方回測, 三key)
    'aco-k3': async () => {
        await solve(K3, 'short', { methodOml: 'ACO', NContiguous: 15, thsTp: [1, 3, 5], thsSl: [2, 4], ...loose, useShowLog: true }, 11)
    },

    //useShowLog為false之真實最佳化函數(官方回測; 記憶回傳之路徑不經日誌分支), 同一資料夾連續兩次(第二次與既有策略比較)
    'rga-nolog': async () => {
        let o = { methodOml: 'RGA', Np: 12, NContiguous: 12, ...loose, useShowLog: false }
        await solve(K2, 'long', o, 13)
        await solve(K2, 'long', o, 14)
    },

    //estimFinder(組成、模式與指標key皆隨機, 由opt.random決定; 2.0.77以前之版本由固定之Math.random決定, 故與其對拍時本情境不同), 連續三次寫入同一夾
    'finder': async () => {
        for (let i = 0; i < 3; i++) {
            await estimFinder(ottCnt, 'btc', 'BTCUSDT', '4hr', fdOhlc, fdParam, fdSt, withPv({ timeStart, timeEnd, methodOml: 'PSO', Np: 10, NContiguous: 10, thsTp: [1, 2, 3], thsSl: [1, 2], ...loose, useShowLog: true, random: mulberry32(12 + i) }))
        }
    },

    //estimFinder未給opt.random(組成、模式、指標key與最佳化皆用預設之亂數來源: Math.random、lodash sample、wsemi randomIntsNdpRange與random), 連續三次寫入同一夾
    'finder-norandom': async () => {
        for (let i = 0; i < 3; i++) {
            await estimFinder(ottCnt, 'btc', 'BTCUSDT', '4hr', fdOhlc, fdParam, fdSt, withPv({ timeStart, timeEnd, methodOml: 'PSO', Np: 10, NContiguous: 10, thsTp: [1, 2, 3], thsSl: [1, 2], ...loose, useShowLog: true }))
        }
    },

}

await scenes[scene]()
rets.push(`Math.random draws ${nMathRandom}`)

fs.writeFileSync(path.resolve(fdScene, 'ret.txt'), rets.join('\n'), 'utf8')
fs.writeFileSync(path.resolve(fdScene, 'log.txt'), logs.join('\n'), 'utf8')
fs.writeFileSync(path.resolve(fdRun, '..', `stats-${scene}.json`), JSON.stringify(stats), 'utf8')
process.stdout.write(`done ${scene} logs=${logs.length} rets=${rets.length}\n`)
