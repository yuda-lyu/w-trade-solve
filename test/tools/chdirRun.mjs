//以固定亂數執行求解, 其間切換工作目錄, 供unit-pathAtCall.test.mjs以子行程呼叫(本檔不帶.test.中綴, 不會被mocha當測試檔抓取). 工作目錄為整個行程共用, 於測試行程內切換會影響其他案
//  用法: node test/tools/chdirRun.mjs <進入點> <甲夾> <乙夾> <rel | abs> <none | call | filter | eval>
//    甲、乙兩夾各有data-ohlc、data-param(由測試檔先備好, 內容不同); 切換時機: none 不切換, call 呼叫後立即, filter 於過濾函數內(estimPicks及其上層), eval 於求解開始後
//  輸出(JSON, 末行): { err }, err為reject之訊息, 成功為空字串; 策略檔由測試檔讀取


import path from 'path'
import ott from 'w-trade-backtest/src/ott.mjs'
import estimKeys from '../../src/estimKeys.mjs'
import estimPicks from '../../src/estimPicks.mjs'
import estimComps from '../../src/estimComps.mjs'
import estimFinder from '../../src/estimFinder.mjs'


let [entry, A, B, form, when] = process.argv.slice(2)


//mulberry32, 固定種子之亂數(交給最佳化演算法, 使各次之求解過程相同)
let mulberry32 = (a) => () => {
    a |= 0
    a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
}


let at = (p) => form === 'abs' ? path.join(A, p) : `./${p}`
let moveAt = (k) => {
    if (k === when) {
        process.chdir(B)
    }
}


let opt = {
    random: mulberry32(7),
    thsTp: [3],
    thsSl: [2],
    thNumTrade: 1,
    thRWin: 0,
    thREquivalentCumuProfitOrLossFinalNormYear: -100000,
    NPop: 4,
    NContiguous: 1,
    funFilterKeysNorm: async (ks) => {
        moveAt('filter')
        return ks
    },
}


//求解開始後才切換: 以最佳化演算法首次取亂數時為準
if (when === 'eval') {
    let random = opt.random
    opt.random = () => {
        moveAt('eval')
        return random()
    }
}


let key = 'btc_4hr_ma_1day'
let [fdOhlc, fdParam, fdData] = [at('data-ohlc'), at('data-param'), at('strategy')]
let base = [ott, 'btc', 'BTCUSDT', '4hr', fdOhlc, fdParam]
let [timeStart, timeEnd] = ['2020-01-01T00:00:00', '2020-01-10T20:00:00']


let calls = {
    estimKeys: () => estimKeys(...base, timeStart, timeEnd, 'long', [key], fdData, opt),
    estimPicks: () => estimPicks(...base, timeStart, timeEnd, 'long', ({ keysNorm }) => keysNorm, fdData, opt),
    estimComps: () => estimComps(...base, timeStart, timeEnd, 'long', '1,0,0', fdData, opt),
    estimFinder: () => estimFinder(...base, fdData, { ...opt, mode: 'long', comps: '1,0,0', timeStart, timeEnd }),
}


process.chdir(A)
let pm = calls[entry]()
moveAt('call')
let err = await pm.then(() => '', (e) => e.message)
console.log(JSON.stringify({ err, moved: process.cwd() !== A }))
