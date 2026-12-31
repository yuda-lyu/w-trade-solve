//子行程(測試用): 掛上keyOrderHook後載入本套件, 使estimPicks所得之指標key清單為刻意不排序者, 驗挑key之結果與清單順序無關(WS-RD-05), 結果以最後一行JSON輸出
//  node test/tools/keyOrderRun.mjs <暫存夾> <picks|solve>
//    picks: 每種重排各呼叫estimPicks一次, 輸出{given(提供者所給之清單), got(funPickKeys收到之三類)}
//    solve: 每種重排各以同一固定亂數序列呼叫estimComps與estimFinder一次, 輸出{given, calls(各次評估之方向、keys、門檻與止盈止損)}
//  module.register需Node >= 20.6(或18.19), 由呼叫端之測試先判定
import { register } from 'module'

let fdTmp = process.argv[2]
let kind = process.argv[3]
register('./keyOrderHook.mjs', { parentURL: import.meta.url })

let { default: estimPicks } = await import('../../src/estimPicks.mjs')
let { default: estimComps } = await import('../../src/estimComps.mjs')
let { default: estimFinder } = await import('../../src/estimFinder.mjs')
let { default: ott } = await import('w-trade-backtest/src/ott.mjs')
let { buildFdData, name, symbol, interval } = await import('../unit-setup.mjs')

//orders, 重排方式: sorted為對照, 其餘皆使清單不為排序後之順序
let orders = {
    sorted: (ks) => ks.sort(),
    reverse: (ks) => ks.sort().reverse(),
    rotate: (ks) => {
        ks.sort()
        return [...ks.slice(3), ...ks.slice(0, 3)]
    },
}

//mulberry32, 固定種子之產生[0,1)函數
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

let out = {}
if (kind === 'picks') {
    //檔名大小寫混用、含底線與數字: 字碼順序為 數字 < 大寫 < 底線 < 小寫
    let d = buildFdData(fdTmp, 'order', ['a_2', 'B_1', '_c', 'a_10', 'A_3', 'index_b', 'index_A', 'index__c', 'x_vbs_b', 'x_vbs_A', 'X_vbs_b1'], { n: 10 })
    for (let [tag, order] of Object.entries(orders)) {
        globalThis.__keyOrder = order
        globalThis.__keysGiven = null
        let got = null
        let funPickKeys = (r) => {
            got = JSON.parse(JSON.stringify(r))
            return [] //使estimKeys於keys檢核即拒絕, 不進入求解
        }
        let msg = ''
        try {
            await estimPicks(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', funPickKeys, d.fdData, {})
        }
        catch (err) {
            msg = err.message
        }
        out[tag] = { given: globalThis.__keysGiven, got, msg }
    }
}
else {
    let d = buildFdData(fdTmp, 'solve', ['btc_4hr_kdj', 'btc_4hr_ma_1day', 'btc_4hr_ma_2day', 'btc_4hr_rsi', 'index_dxy', 'index_fear_greed', 'btc_4hr_vbs_ratio', 'btc_4hr_vbs_sum'], { n: 30 })
    let quickOml = { methodOml: 'PSO', Np: 4, Nl: 3, NContiguous: 2, thsTp: [1, 2], thsSl: [1, 2] }
    let fns = {
        comps: (o) => estimComps(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', '2,1,1', d.fdData, o),
        finder: (o) => estimFinder(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.fdData, { timeStart: d.timeStart, timeEnd: d.timeEnd, ...o }),
    }
    for (let [fn, call] of Object.entries(fns)) {
        out[fn] = {}
        for (let [tag, order] of Object.entries(orders)) {
            globalThis.__keyOrder = order
            globalThis.__keysGiven = null
            let calls = []
            //替身評估核心: 摘要未達門檻, 故不寫策略檔
            let core = async ({ strategy }) => {
                calls.push([strategy.mode, strategy.conds.map((c) => [c.key, c.sym, c.th]), strategy.settings.rTakeProfit, strategy.settings.rStopLoss])
                return { summary: { numTrade: 3, rWin: '10.00%', uEquityFinal: 900, rEquivalentCumuProfitOrLossFinalNormYear: '-5.00%' } }
            }
            await call({ ...quickOml, funRunStrategyCustom: core, random: mulberry32(21) })
            out[fn][tag] = { given: globalThis.__keysGiven, calls }
        }
    }
}

console.log(JSON.stringify(out))
