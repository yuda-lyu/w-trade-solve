//未給opt.random時之取值來源與次序(WS-RD-03)之子行程驅動: 由unit-estimFinderRandom.test.mjs以 node --import unsetRandomPreload.mjs 起
//  node --import <unsetRandomPreload> test/tools/unsetRandomRun.mjs <資料根夾>
//  做法: Math.random已於載入前換成固定序列; 呼叫estimFinder(不給mode、comps、random), 取第一次評估之mode與keys;
//    再自頭重放同一序列, 以2.0.77之原取值方式(Math.random選多空、lodash sample選組成、wsemi randomIntsNdpRange挑key)重算同一結果, 兩者須相同
//  另算「若挑key改經Fisher-Yates(Math.random)」之結果, 供測試驗證序列對此有鑑別力(兩者須不同)
//  另以給了opt.random(mulberry32)再跑一次, 回報此次求解取用Math.random之次數(須為0; 因Math.random已於載入前固定, lodash於載入時捕捉者亦計入)與評估次數(須>0, 證明確有求解)
//  輸出最後一行: RESULT <JSON>
import path from 'path'
import sample from 'lodash-es/sample.js'
import randomIntsNdpRange from 'wsemi/src/randomIntsNdpRange.mjs'
import ott from 'w-trade-backtest/src/ott.mjs'
import estimFinder from '../../src/estimFinder.mjs'
import { buildFdData, name, symbol, interval } from '../unit-setup.mjs'

let fdBase = path.resolve(process.argv[2])

let keysNorm = ['btc_4hr_kdj', 'btc_4hr_ma_1day', 'btc_4hr_ma_2day', 'btc_4hr_rsi']
let keysIndex = ['index_dxy', 'index_fear_greed']
let keysVolumn = ['btc_4hr_vbs_ratio']
let d = buildFdData(fdBase, 'base', [...keysNorm, ...keysIndex, ...keysVolumn], { n: 30 })

//estimFinder內之18種預設組成(依序)
let compsAll = ['2,0,0', '3,0,0', '4,0,0', '2,1,0', '3,1,0', '4,1,0', '2,2,0', '3,2,0', '4,2,0', '2,0,1', '3,0,1', '4,0,1', '2,1,1', '3,1,1', '4,1,1', '2,2,1', '3,2,1', '4,2,1']

//替身評估核心: 記錄第一次評估之mode與keys
let first = null
let core = async ({ strategy }) => {
    if (first === null) {
        first = { mode: strategy.mode, keys: strategy.conds.map((c) => c.key) }
    }
    return { summary: { numTrade: 3, rWin: '10.00%', uEquityFinal: 900, rEquivalentCumuProfitOrLossFinalNormYear: '-5.00%' } }
}

//各類收到之key清單(依funFilterKeys*收到之序)
let got = {}
let idf = (k) => async (ks) => {
    got[k] = ks
    return ks
}

let quickOml = { methodOml: 'PSO', Np: 4, Nl: 3, NContiguous: 2, thsTp: [1, 2], thsSl: [1, 2] }

//實際: 不給mode、comps、random
globalThis.__unsetRandom.reset()
await estimFinder(ott, name, symbol, interval, d.fdOhlc, d.fdParam, path.resolve(fdBase, 'st'), {
    timeStart: d.timeStart,
    timeEnd: d.timeEnd,
    ...quickOml,
    funRunStrategyCustom: core,
    funFilterKeysNorm: idf('norm'),
    funFilterKeysIndex: idf('index'),
    funFilterKeysVolumn: idf('volumn'),
})

//給了opt.random時: 整個求解不取用Math.random(Math.random已於載入前換成序列, 故lodash於載入時捕捉者亦計入); 替身核心使摘要不過門檻、不寫策略檔(寫檔之暫存檔名另耗用Math.random)
let mulberry32 = (seed) => {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}
let evals2 = 0
let core2 = async () => {
    evals2++
    return { summary: { numTrade: 3, rWin: '10.00%', uEquityFinal: 900, rEquivalentCumuProfitOrLossFinalNormYear: '-5.00%' } }
}
globalThis.__unsetRandom.reset()
await estimFinder(ott, name, symbol, interval, d.fdOhlc, d.fdParam, path.resolve(fdBase, 'st2'), {
    timeStart: d.timeStart,
    timeEnd: d.timeEnd,
    ...quickOml,
    funRunStrategyCustom: core2,
    random: mulberry32(11),
})
let drawsGiven = globalThis.__unsetRandom.draws

//重算(2.0.77之取值方式)與替代算法(挑key改經Fisher-Yates)之共同骨架
let derive = (pick) => {
    globalThis.__unsetRandom.reset()
    let mode = Math.random() < 0.5 ? 'long' : 'short'
    let comps = sample(compsAll)
    let cs = comps.split(',').map(Number)
    let keys = []
    for (let [i, ks] of [got.norm, got.index, got.volumn].entries()) {
        if (cs[i] >= 1) {
            keys.push(...pick(ks.length - 1, cs[i]).map((k) => ks[k]))
        }
    }
    return { mode, comps, keys }
}

//替代算法(測試前提用): 部分Fisher-Yates, 每步取[i, hi]內整數, 只剩一個候選之步不取值(同src/_random.mjs之randIntsNdpOf)
let fy = (hi, n) => {
    let m = hi + 1
    let k = Math.min(n, m)
    let a = Array.from({ length: m }, (v, i) => i)
    for (let i = 0; i < k; i++) {
        let lo = i
        let j = lo === hi ? lo : Math.min(Math.floor(Math.random() * (hi - lo + 1) + lo), hi)
        let t = a[i]
        a[i] = a[j]
        a[j] = t
    }
    return a.slice(0, k)
}

let ref = derive((hi, n) => randomIntsNdpRange(0, hi, n))
let alt = derive(fy)

console.log('RESULT ' + JSON.stringify({ actual: first, ref, alt, drawsGiven, evals2 }))
