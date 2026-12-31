import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'
import * as nodeModule from 'module'
import { fileURLToPath, pathToFileURL } from 'url'
import estimFinder from '../src/estimFinder.mjs'
import estimComps from '../src/estimComps.mjs'
import estimKeys from '../src/estimKeys.mjs'
import { randIntOf, randIntsNdpOf } from '../src/_random.mjs'
import ott from 'w-trade-backtest/src/ott.mjs'
import { buildFdTmp, buildFdData, name, symbol, interval } from './unit-setup.mjs'


//規格來源: src/estimFinder.mjs、src/estimComps.mjs、src/estimPicks.mjs、src/_random.mjs(規則帳本WS-RD-01 ~ WS-RD-05)
//  WS-RD-01 opt.random: undefined與null為未給; 給了而非函數(含假值)即throw 'invalid opt.random: must be a function'(不帶值), 先於取值、建夾與載入數據
//  WS-RD-02 給了時: 選多空(未給mode時)random() < 0.5為long; 選組成(未給comps時)為18種預設之第floor(r * 18)個;
//    各類挑key為部分Fisher-Yates(第i步與i + floor(r * (m - i))互換, 取前min(n, m)個), 依一般、指數、成交量之序; 只有一個候選之取值不呼叫random;
//    取整之公式同w-optimization之randInt(floor(r * (hi - lo + 1) + lo), 大於hi時鉗制至hi);
//    其後同一函數原樣交給最佳化函數; 整個求解不取用Math.random(未寫策略檔時; 載入後換上之Math.random以進程內之案計數, lodash於載入時捕捉者以子行程之案計數)
//  WS-RD-03 未給時同既有: 選多空只取1次Math.random; 選組成(lodash sample)與挑key(wsemi randomIntsNdpRange)之取值來源與次序不變(子行程先固定Math.random再載入套件, 與2.0.77之取值方式重算比對; test/tools/unsetRandomPreload.mjs、unsetRandomRun.mjs)
//  WS-RD-04 同一輸入與同一random序列之策略檔逐位相同(solve.timeSolved、summary.timeTest除外), 換序列則不同
//  WS-RD-05 指標key依字碼單元排序後才分類與挑選, 同一random序列之結果與檔案系統之列舉順序無關
//  觀察方式: 替身評估核心(opt.funRunStrategyCustom)記錄每次評估之策略(conds之key與門檻、止盈止損), 由此得挑出之key與最佳化之取值序列


let fdTmp = buildFdTmp('estimFinderRandom')


//keysParam: 一般類4個、指數類2個、成交量類1個(分類依estimPicks: index_開頭為指數類, 含_vbs_為成交量類)
let keysNorm = ['btc_4hr_kdj', 'btc_4hr_ma_1day', 'btc_4hr_ma_2day', 'btc_4hr_rsi']
let keysIndex = ['index_dxy', 'index_fear_greed']
let keysVolumn = ['btc_4hr_vbs_ratio']
let keysParam = [...keysNorm, ...keysIndex, ...keysVolumn]


//compsAll: estimFinder內之18種預設組成(依序)
let compsAll = ['2,0,0', '3,0,0', '4,0,0', '2,1,0', '3,1,0', '4,1,0', '2,2,0', '3,2,0', '4,2,0', '2,0,1', '3,0,1', '4,0,1', '2,1,1', '3,1,1', '4,1,1', '2,2,1', '3,2,1', '4,2,1']


let d = null //測試資料(30根, 2020-01-01起)
let dOld = null //測試資料(30根, 2022-07-01起; 預設timeStart恰通過、預設timeEnd超出, 以錯誤訊息之timeEnd反推mode)
let d2 = null //測試資料(30根, 成交量類2個key: 供驗證成交量類之取值次序)


//mulberry32, 固定種子之產生[0,1)函數(測試自帶, 序列凍結於本檔)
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


//scripted, 依序回傳vs之各值, 用盡後改由then; 記錄呼叫次數(n)
let scripted = (vs, then = mulberry32(99)) => {
    let f = () => {
        let v = f.n < vs.length ? vs[f.n] : then()
        f.n++
        return v
    }
    f.n = 0
    return f
}


//recCore, 替身評估核心: 記錄每次評估之策略(keys、門檻、止盈止損); 摘要使三門檻(預設)皆不通過, 故不寫策略檔
let recCore = () => {
    let calls = []
    let core = async ({ strategy }) => {
        calls.push({
            keys: strategy.conds.map((c) => c.key),
            th: strategy.conds.map((c) => `${c.sym}${c.th}`),
            tp: strategy.settings.rTakeProfit,
            sl: strategy.settings.rStopLoss,
        })
        return { summary: { numTrade: 3, rWin: '10.00%', uEquityFinal: 900, rEquivalentCumuProfitOrLossFinalNormYear: '-5.00%' } }
    }
    return { calls, core }
}


//quickOml, 縮小求解量
let quickOml = { methodOml: 'PSO', Np: 4, Nl: 3, NContiguous: 2, thsTp: [1, 2], thsSl: [1, 2] }


//cntOf, 一組key之各類個數[一般, 指數, 成交量]
let cntOf = (ks) => [ks.filter((k) => keysNorm.includes(k)).length, ks.filter((k) => keysIndex.includes(k)).length, ks.filter((k) => keysVolumn.includes(k)).length]


//wantOf, 第j種預設組成應挑出之各類個數(各類key不足時為該類key數)
let wantOf = (j) => {
    let w = compsAll[j].split(',').map(Number)
    return [Math.min(w[0], 4), Math.min(w[1], 2), Math.min(w[2], 1)]
}


//finder, 以d之時間窗呼叫estimFinder
let finder = (fdData, opt) => estimFinder(ott, name, symbol, interval, d.fdOhlc, d.fdParam, fdData, { timeStart: d.timeStart, timeEnd: d.timeEnd, ...opt })


//comps, 以d之時間窗呼叫estimComps
let comps = (cs, fdData, opt) => estimComps(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', cs, fdData, opt)


//catchMsg, 取得reject之錯誤訊息
let catchMsg = async (pm) => {
    try {
        await pm
    }
    catch (err) {
        //時間範圍超出資料時, w-data-tdprovide之訊息為固定詞彙, 實際之時間在err.timeStart、err.timeEnd; 併入字串供各案比對所用之預設或覆寫值
        let ts = err.timeStart === undefined ? '' : ` timeStart[${err.timeStart}]`
        let te = err.timeEnd === undefined ? '' : ` timeEnd[${err.timeEnd}]`
        return `${err.message}${ts}${te}`
    }
    throw new Error('未如預期reject')
}


//libOf, 讀資料夾內策略檔, 遮蔽solve.timeSolved與summary.timeTest(當下時刻)後, 回傳{檔名: 內容}
let libOf = (fd) => {
    let r = {}
    if (!fs.existsSync(fd)) {
        return r
    }
    for (let f of fs.readdirSync(fd).sort()) {
        let s = JSON.parse(fs.readFileSync(path.resolve(fd, f), 'utf8'))
        if (s.solve) {
            s.solve.timeSolved = '-'
        }
        if (s.summary) {
            s.summary.timeTest = '-'
        }
        r[f] = JSON.stringify(s)
    }
    return r
}


//withMathRandom, 執行期間把Math.random換成f(結束後還原)
let withMathRandom = async (f, run) => {
    let orig = Math.random
    Math.random = f
    try {
        return await run()
    }
    finally {
        Math.random = orig
    }
}


describe('estimFinder、estimComps之opt.random', function() {

    this.timeout(120000)

    before(function() {
        d = buildFdData(fdTmp, 'base', keysParam, { n: 30 })
        dOld = buildFdData(fdTmp, 'old', keysParam, { n: 30, base: Date.UTC(2022, 6, 1) })
        d2 = buildFdData(fdTmp, 'vol2', [...keysNorm, ...keysIndex, 'btc_4hr_vbs_ratio', 'btc_4hr_vbs_ratio2'], { n: 30 })
    })

    after(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
    })

    describe('WS-RD-01 檢測', function() {

        //invalids, 非函數之值(含假值與包裝物件)
        let invalids = [true, false, 0, 1, NaN, '', 'x', {}, [], Object(1), Symbol('s'), Object(Symbol('s'))]

        it('estimFinder: 給了而非函數即reject固定訊息(不帶值), 不建fdData、先於載入數據(序列夾不存在亦先得此錯誤)', async function() {
            for (let v of invalids) {
                let fdData = path.resolve(fdTmp, 'chk-finder', 'data-strategy')
                let msg = await catchMsg(estimFinder(ott, name, symbol, interval, path.resolve(fdTmp, 'no-ohlc'), path.resolve(fdTmp, 'no-param'), fdData, { random: v }))
                assert.strictEqual(msg, 'invalid opt.random: must be a function', `值之型別 ${typeof v}`)
                assert.strictEqual(fs.existsSync(fdData), false, '不建fdData')
            }
        })

        it('estimComps: 給了而非函數即reject固定訊息(不帶值), 不建fdData、先於載入數據', async function() {
            for (let v of invalids) {
                let fdData = path.resolve(fdTmp, 'chk-comps', 'data-strategy')
                let msg = await catchMsg(estimComps(ott, name, symbol, interval, path.resolve(fdTmp, 'no-ohlc'), path.resolve(fdTmp, 'no-param'), d.timeStart, d.timeEnd, 'long', '1,0,0', fdData, { random: v }))
                assert.strictEqual(msg, 'invalid opt.random: must be a function', `值之型別 ${typeof v}`)
                assert.strictEqual(fs.existsSync(fdData), false, '不建fdData')
            }
        })

        it('檢測次序: chkFdData先於chkRandom(fdData與opt.random皆無效時得fdData之錯誤; 規則帳本WS-RD-01「位置在chkFdData之後」)', async function() {
            for (let v of [false, 0, 'x']) {
                let m1 = await catchMsg(estimFinder(ott, name, symbol, interval, d.fdOhlc, d.fdParam, '', { random: v }))
                assert.strictEqual(m1, 'invalid fdData: must be a non-empty string', `estimFinder 值之型別 ${typeof v}`)
                let m2 = await catchMsg(estimComps(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', '1,0,0', '', { random: v }))
                assert.strictEqual(m2, 'invalid fdData: must be a non-empty string', `estimComps 值之型別 ${typeof v}`)
            }
        })

        it('undefined與null為未給: 照常求解(停在預設timeEnd超出資料範圍之檢核, 與未給opt.random相同)', async function() {
            for (let v of [undefined, null]) {
                let msg = await catchMsg(estimFinder(ott, name, symbol, interval, dOld.fdOhlc, dOld.fdParam, dOld.fdData, { comps: '1,0,0', mode: 'long', random: v }))
                assert.match(msg, /timeEnd\[2025-04-08T00:00:00\]/, `實得: ${msg}`)
            }
        })

    })

    describe('WS-RD-02 給了opt.random時之取值', function() {

        it('選多空: 首個取值 < 0.5 為long, >= 0.5 為short(以預設timeEnd反推)', async function() {
            for (let [r, te] of [[0, '2025-04-08'], [0.4999, '2025-04-08'], [0.5, '2025-10-06'], [0.9999, '2025-10-06']]) {
                let rnd = scripted([r])
                let msg = await catchMsg(estimFinder(ott, name, symbol, interval, dOld.fdOhlc, dOld.fdParam, dOld.fdData, { comps: '1,0,0', random: rnd }))
                assert.ok(msg.indexOf(`timeEnd[${te}T00:00:00]`) >= 0, `r=${r} 實得: ${msg}`)
            }
        })

        it('選組成: 第2個取值r取18種預設之第floor(r * 18)個(以挑出之各類key數驗證), 先多空後組成', async function() {
            for (let j of [0, 4, 12, 17]) {
                let { calls, core } = recCore()
                //r0=0.3: long; r1: 組成之索引j; 其後(挑key與最佳化)由mulberry32
                let rnd = scripted([0.3, (j + 0.5) / 18])
                await finder(path.resolve(fdTmp, `cp-${j}`, 'data-strategy'), { ...quickOml, funRunStrategyCustom: core, random: rnd })
                assert.ok(calls.length > 0, '替身核心須被呼叫')
                let ks = calls[0].keys
                let cnt = [ks.filter((k) => keysNorm.includes(k)).length, ks.filter((k) => keysIndex.includes(k)).length, ks.filter((k) => keysVolumn.includes(k)).length]
                let want = compsAll[j].split(',').map(Number)
                assert.deepStrictEqual(cnt, [Math.min(want[0], 4), Math.min(want[1], 2), Math.min(want[2], 1)], `j=${j} keys=${ks}`)
            }
        })

        it('選組成: r接近1(小於1之最大雙精度值)時取末個', async function() {
            let { calls, core } = recCore()
            let rnd = scripted([0.3, 0.9999999999999999])
            await finder(path.resolve(fdTmp, 'cp-last', 'data-strategy'), { ...quickOml, funRunStrategyCustom: core, random: rnd })
            let ks = calls[0].keys
            assert.deepStrictEqual([ks.filter((k) => keysNorm.includes(k)).length, ks.filter((k) => keysIndex.includes(k)).length, ks.filter((k) => keysVolumn.includes(k)).length], [4, 2, 1])
        })

        it('選組成(estimFinder之取值處): 取整為floor(r * 18)而非四捨五入, random回1時鉗制至末個', async function() {
            //r=0.03 -> floor(0.54)=0('2,0,0'; 四捨五入之round(0.51)=1得'3,0,0'); r=0.97 -> floor(17.46)=17('4,2,1'; 四捨五入之round(16.49)=16得'3,2,1'); r=1 -> 鉗制至17(不鉗制則得undefined而reject)
            for (let [r, j] of [[0.03, 0], [0.97, 17], [1, 17]]) {
                let { calls, core } = recCore()
                await finder(path.resolve(fdTmp, `fl-${j}-${r}`, 'data-strategy'), { ...quickOml, funRunStrategyCustom: core, random: scripted([0.3, r], mulberry32(4)) })
                assert.deepStrictEqual(cntOf(calls[0].keys), wantOf(j), `r=${r} keys=${calls[0].keys}`)
            }
        })

        it('已給mode而未給comps: 首個取值即用於選組成(不取多空之值)', async function() {
            for (let j of [0, 4, 12, 17]) {
                let { calls, core } = recCore()
                let rnd = scripted([(j + 0.5) / 18], mulberry32(3))
                await finder(path.resolve(fdTmp, `mg-${j}`, 'data-strategy'), { ...quickOml, mode: 'short', funRunStrategyCustom: core, random: rnd })
                assert.deepStrictEqual(cntOf(calls[0].keys), wantOf(j), `j=${j} keys=${calls[0].keys}`)
            }
        })

        it('取整之公式(randIntOf、randIntsNdpOf): 各整數之區間之下緣與上緣皆取到該整數, random回1時鉗制至hi, 只有一個候選時不呼叫random', function() {
            //公式floor(r * m + lo)(m = hi - lo + 1, 同w-optimization之randInt): 取到k之r為[(k - lo) / m, (k - lo + 1) / m), 故於下緣之上與上緣之下各取一值
            let eps = 1e-9
            for (let [lo, hi] of [[0, 17], [0, 1], [3, 7], [-2, 2]]) {
                let m = hi - lo + 1
                for (let k = lo; k <= hi; k++) {
                    for (let r of [(k - lo) / m + eps, (k - lo + 1) / m - eps]) {
                        let rnd = scripted([r])
                        assert.strictEqual(randIntOf(rnd, lo, hi), k, `lo=${lo} hi=${hi} r=${r}`)
                        assert.strictEqual(rnd.n, 1)
                    }
                }
                assert.strictEqual(randIntOf(() => 1, lo, hi), hi, `random回1時鉗制: lo=${lo} hi=${hi}`)
                assert.strictEqual(randIntOf(() => 0, lo, hi), lo)
            }
            let one = scripted([])
            assert.strictEqual(randIntOf(one, 5, 5), 5)
            assert.strictEqual(one.n, 0)
            //randIntsNdpOf(手算): [10,11,12,13]; 第0步r=0.99 -> 與0 + floor(0.99 * 4) = 3互換 -> [13,11,12,10]; 第1步r=0 -> 與1互換(不動);
            //  第2步r=0.5 -> 與2 + floor(0.5 * 2) = 3互換 -> [13,11,10,12]; 第3步只剩一個候選, 不取值
            let r3 = scripted([0.99, 0, 0.5])
            assert.deepStrictEqual(randIntsNdpOf(r3, 10, 13, 4), [13, 11, 10, 12])
            assert.strictEqual(r3.n, 3)
            //各步之取整為floor(r * (m - i)): 全取r=0.2於[10,13]挑3個 -> 第0步floor(0.8)=0(不動)、第1步1 + floor(0.6)=1(不動)、第2步2 + floor(0.4)=2(不動) -> [10,11,12](四捨五入之round(0.2 * 3)=1等會得不同結果)
            let r4 = scripted([0.2, 0.2, 0.2])
            assert.deepStrictEqual(randIntsNdpOf(r4, 10, 13, 3), [10, 11, 12])
            assert.strictEqual(r4.n, 3)
            //個數大於候選數者只取全部候選(2個候選挑5個 -> 2個, 末步只剩一個候選故只取值1次)
            let r5 = scripted([0.99])
            assert.deepStrictEqual(randIntsNdpOf(r5, 10, 11, 5), [11, 10])
            assert.strictEqual(r5.n, 1)
        })

        it('挑key: 部分Fisher-Yates之結果與順序(手算), 依一般、指數之序取值', async function() {
            //一般類(依funFilterKeysNorm收到之序)m=4挑2: r0=0.6 -> 第0步與floor(0.6*4)=2互換 -> 取索引2; r1=0.1 -> 第1步與1+floor(0.1*3)=1互換(不動) -> 取索引1
            //指數類m=2挑1: r2=0.7 -> 第0步與floor(0.7*2)=1互換 -> 取索引1
            let got = {}
            let { calls, core } = recCore()
            let rnd = scripted([0.6, 0.1, 0.7])
            await comps('2,1,0', path.resolve(fdTmp, 'pk-1', 'data-strategy'), {
                ...quickOml,
                funRunStrategyCustom: core,
                random: rnd,
                funFilterKeysNorm: async (ks) => {
                    got.norm = ks
                    return ks
                },
                funFilterKeysIndex: async (ks) => {
                    got.index = ks
                    return ks
                },
            })
            assert.deepStrictEqual(calls[0].keys, [got.norm[2], got.norm[1], got.index[1]])
        })

        it('挑key: 依一般、指數、成交量之序取值(成交量類2個key挑2個, 取序列之第3個值), 輸出依同序', async function() {
            //一般類4個挑1個: r0=0.6 -> floor(0.6 * 4)=2 -> 取索引2; 指數類2個挑1個: r1=0.9 -> floor(0.9 * 2)=1 -> 取索引1;
            //成交量類2個挑2個: r2=0.1 -> 第0步floor(0.1 * 2)=0(不動), 第1步只剩一個候選不取值 -> 取索引0、1;
            //  若成交量類先於指數類取值: 成交量類得r1=0.9 -> [1, 0]、指數類得r2=0.1 -> 索引0, 與預期不同
            let got = {}
            let capture = (k) => async (ks) => {
                got[k] = ks
                return ks
            }
            let { calls, core } = recCore()
            let rnd = scripted([0.6, 0.9, 0.1], mulberry32(5))
            await estimComps(ott, name, symbol, interval, d2.fdOhlc, d2.fdParam, d2.timeStart, d2.timeEnd, 'long', '1,1,2', path.resolve(fdTmp, 'pk-3', 'data-strategy'), {
                ...quickOml,
                funRunStrategyCustom: core,
                random: rnd,
                funFilterKeysNorm: capture('norm'),
                funFilterKeysIndex: capture('index'),
                funFilterKeysVolumn: capture('volumn'),
            })
            assert.strictEqual(got.volumn.length, 2, '成交量類須有2個key(鑑別前提)')
            assert.deepStrictEqual(calls[0].keys, [got.norm[2], got.index[1], got.volumn[0], got.volumn[1]])
        })

        it('挑key: 個數超過該類key數時取全部(順序依取值); 只剩一個候選之步不呼叫random(挑key恰耗用1次)', async function() {
            //一般類只留2個(m=2)挑4: 第0步r0=0.9 -> 與floor(0.9*2)=1互換 -> [1,0]; 第1步只剩一個候選, 不取值
            //挑key之後之取值為最佳化函數所用: 與以同種子直接呼叫estimKeys(同一keys)之評估序列逐項相同 => 挑key恰耗用1次
            let got = {}
            let a = recCore()
            await comps('4,0,0', path.resolve(fdTmp, 'pk-2a', 'data-strategy'), {
                ...quickOml,
                funRunStrategyCustom: a.core,
                random: scripted([0.9], mulberry32(13)),
                funFilterKeysNorm: async (ks) => {
                    got.norm = ks.slice(0, 2)
                    return got.norm
                },
            })
            assert.deepStrictEqual(a.calls[0].keys, [got.norm[1], got.norm[0]])
            let b = recCore()
            await estimKeys(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', [got.norm[1], got.norm[0]], path.resolve(fdTmp, 'pk-2b', 'data-strategy'), { ...quickOml, funRunStrategyCustom: b.core, random: mulberry32(13) })
            assert.ok(a.calls.length > 3, '須有多次評估(鑑別前提)')
            assert.deepStrictEqual(a.calls, b.calls)
        })

        it('挑key: 向已清空之類別挑選時同未給opt.random(unit-estimComps): 取樣範圍上界為-1而throw, 且不呼叫random', async function() {
            let rnd = scripted([])
            let msg = await catchMsg(comps('1,0,0', path.resolve(fdTmp, 'pk-empty', 'data-strategy'), { ...quickOml, random: rnd, funFilterKeysNorm: async () => [] }))
            assert.strictEqual(msg, 'invalid vstart: must be <= vend')
            assert.strictEqual(rnd.n, 0, '候選為0個時不取值')
        })

        it('挑key: 各類只有1個候選而各挑1個時不呼叫random(最佳化函數收到之序列與直接呼叫estimKeys同)', async function() {
            //estimFinder(給mode與comps、各類只留1個key) 與 estimKeys(同一keys) 以同種子之random求解, 替身核心所見之評估序列逐項相同 => 挑key未耗用, 且同一函數原樣交給最佳化函數
            let one = async (ks) => ks.slice(0, 1)
            let a = recCore()
            await finder(path.resolve(fdTmp, 'one-a', 'data-strategy'), { ...quickOml, mode: 'short', comps: '1,1,0', funFilterKeysNorm: one, funFilterKeysIndex: one, funRunStrategyCustom: a.core, random: mulberry32(7) })
            let b = recCore()
            await estimKeys(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'short', [keysNorm[0], keysIndex[0]], path.resolve(fdTmp, 'one-b', 'data-strategy'), { ...quickOml, funRunStrategyCustom: b.core, random: mulberry32(7) })
            assert.ok(a.calls.length > 3, '須有多次評估(鑑別前提)')
            assert.deepStrictEqual(a.calls, b.calls)
        })

        it('傳遞: estimFinder之random依序用於多空、組成、挑key, 其後同一函數交給最佳化函數(與手動先取3值後呼叫estimKeys之評估序列相同)', async function() {
            //r0=0.3 -> long; r1=(3+0.5)/18 -> '2,1,0'; 一般類m=4挑2(r2、r3)、指數類m=2挑1(r4); 其後為最佳化函數
            let pre = [0.3, 3.5 / 18, 0.6, 0.1, 0.7]
            let a = recCore()
            await finder(path.resolve(fdTmp, 'pass-a', 'data-strategy'), { ...quickOml, funRunStrategyCustom: a.core, random: scripted(pre, mulberry32(11)) })
            let b = recCore()
            //依上列取值之手算: 一般類取索引2、1, 指數類取索引1
            await estimKeys(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', [keysNorm[2], keysNorm[1], keysIndex[1]], path.resolve(fdTmp, 'pass-b', 'data-strategy'), { ...quickOml, funRunStrategyCustom: b.core, random: mulberry32(11) })
            assert.ok(a.calls.length > 3, '須有多次評估(鑑別前提)')
            assert.deepStrictEqual(a.calls, b.calls)
        })

        it('給了opt.random時整個求解不呼叫載入後換上之Math.random(未寫策略檔; 對照: 未給時會呼叫; lodash於載入時捕捉者見WS-RD-03之子行程案)', async function() {
            let n = 0
            let counting = () => {
                n++
                return 0.25
            }
            let { core } = recCore()
            await withMathRandom(counting, () => finder(path.resolve(fdTmp, 'nomr-a', 'data-strategy'), { ...quickOml, funRunStrategyCustom: core, random: mulberry32(5) }))
            assert.strictEqual(n, 0, '給了opt.random時不得呼叫Math.random')
            await withMathRandom(counting, () => finder(path.resolve(fdTmp, 'nomr-b', 'data-strategy'), { ...quickOml, funRunStrategyCustom: core }))
            assert.ok(n > 0, '對照: 未給opt.random時選多空與最佳化呼叫Math.random')
        })

    })

    describe('WS-RD-03 未給opt.random時同既有', function() {

        it('選多空呼叫Math.random(首個取值 < 0.5 為long)', async function() {
            for (let [r, te] of [[0.25, '2025-04-08'], [0.75, '2025-10-06']]) {
                let msg = await withMathRandom(() => r, () => catchMsg(estimFinder(ott, name, symbol, interval, dOld.fdOhlc, dOld.fdParam, dOld.fdData, { comps: '1,0,0' })))
                assert.ok(msg.indexOf(`timeEnd[${te}T00:00:00]`) >= 0, `r=${r} 實得: ${msg}`)
            }
        })

        it('選多空只取1次Math.random(依序固定序列, 多取一次會改變方向)', async function() {
            //前兩值[0.75, 0.25]: 只取1次得0.75 -> short; 多取一次則得0.25 -> long
            let seq = [0.75, 0.25]
            let n = 0
            let msg = await withMathRandom(() => seq[n++ % seq.length], () => catchMsg(estimFinder(ott, name, symbol, interval, dOld.fdOhlc, dOld.fdParam, dOld.fdData, { comps: '1,0,0' })))
            assert.ok(msg.indexOf('timeEnd[2025-10-06T00:00:00]') >= 0, `實得: ${msg}`)
            assert.strictEqual(n, 1, '組成已給(comps), 資料檢核前Math.random只被取1次(選多空)')
        })

        it('選多空、選組成與挑key之取值來源與次序同2.0.77(子行程先固定Math.random再載入套件: Math.random選多空、lodash sample選組成、wsemi randomIntsNdpRange挑key)', function() {
            //序列[0.25, 0.30, 0.9, 0.1, 0.5, 0.2, 0.8, ...後續mulberry32]:
            //  s0=0.25 -> long; s1=0.30 -> 18種之第5個'4,1,0'; 一般類4個挑4個(lodash取4次、s2 ~ s5, Fisher-Yates於最後一步不取值故只取3次); 指數類2個挑1個: lodash取s6=0.8 -> 第1個, 而少取一次者取s5=0.2 -> 第0個
            let fdBase = path.resolve(fdTmp, 'unset-run')
            let r = spawnSync(process.execPath, ['--import', pathToFileURL(fileURLToPath(new URL('./tools/unsetRandomPreload.mjs', import.meta.url))).href, fileURLToPath(new URL('./tools/unsetRandomRun.mjs', import.meta.url)), fdBase], {
                env: { ...process.env, UNSET_RANDOM_SEQ: JSON.stringify([0.25, 0.30, 0.9, 0.1, 0.5, 0.2, 0.8]) },
                windowsHide: true,
                encoding: 'utf8',
                timeout: 120000,
            })
            assert.strictEqual(r.status, 0, `子行程失敗: ${String(r.stderr).slice(0, 800)}`)
            let line = String(r.stdout).split('\n').filter((s) => s.startsWith('RESULT ')).pop()
            assert.ok(line, `子行程無RESULT行: ${String(r.stdout).slice(0, 400)}`)
            let { actual, ref, alt, drawsGiven, evals2 } = JSON.parse(line.slice('RESULT '.length))
            //給了opt.random時整個求解不取用Math.random(Math.random已於載入前固定, lodash於載入時捕捉者亦計入; 本檔另一案之計數只及載入後換上者)
            assert.ok(evals2 > 3, `須有多次評估(鑑別前提), 實得${evals2}`)
            assert.strictEqual(drawsGiven, 0, '給了opt.random時Math.random(含lodash於載入時捕捉者)一次都不被取用')
            assert.strictEqual(ref.mode, 'long')
            assert.strictEqual(ref.comps, '4,1,0')
            assert.strictEqual(ref.keys.length, 5, '4,1,0 -> 一般類4個 + 指數類1個')
            //鑑別前提: 挑key若改經Fisher-Yates(最後一步不取值)則指數類之挑選不同(序列恰使其不同; 不成立即換序列)
            assert.notDeepStrictEqual(alt.keys, ref.keys, '序列須使「少取一次」之挑key不同於lodash')
            assert.strictEqual(actual.mode, ref.mode, '多空')
            assert.deepStrictEqual(actual.keys, ref.keys, '組成與挑key(與2.0.77之取值方式逐位相同)')
        })

    })

    describe('WS-RD-04 可重現', function() {

        //quickReal, 官方回測(未注入核心)且門檻放寬, 使多數評估入庫
        let quickReal = { methodOml: 'PSO', Np: 6, Nl: 3, NContiguous: 2, thsTp: [1, 2, 3], thsSl: [1, 2], thNumTrade: 1, thRWin: 0, thREquivalentCumuProfitOrLossFinalNormYear: -1e9 }

        it('同一序列(多空、組成、挑key皆隨機)連續3次寫入同一夾, 兩次執行之策略庫逐位相同(除solve.timeSolved、summary.timeTest); 換序列則不同', async function() {
            let run = async (tag, seed) => {
                let fd = path.resolve(fdTmp, `rep-${tag}`, 'data-strategy')
                let rnd = mulberry32(seed)
                for (let i = 0; i < 3; i++) {
                    await finder(fd, { ...quickReal, random: rnd })
                }
                return libOf(fd)
            }
            let a = await run('a', 21)
            let b = await run('b', 21)
            let c = await run('c', 22)
            assert.ok(Object.keys(a).length > 0, '須有策略檔(鑑別前提)')
            assert.deepStrictEqual(b, a)
            assert.notDeepStrictEqual(c, a)
        })

        it('WS-RD-05 同一序列挑出之key與評估序列不受指標key清單之順序影響(estimComps、estimFinder; 子行程以模組解析鉤子把提供者之getKeysParam換成刻意不排序者)', function() {
            this.timeout(120000)
            if (typeof nodeModule.register !== 'function') {
                console.log('略過: module.register需Node >= 20.6(或18.19)')
                this.skip()
            }
            let r = spawnSync(process.execPath, [fileURLToPath(new URL('./tools/keyOrderRun.mjs', import.meta.url)), path.resolve(fdTmp, 'order-run'), 'solve'], { encoding: 'utf8', windowsHide: true, timeout: 100000 })
            assert.strictEqual(r.status, 0, `子行程失敗: ${String(r.stderr).slice(0, 800)}`)
            let o = JSON.parse(String(r.stdout).trim().split('\n').pop())
            assert.deepStrictEqual(Object.keys(o), ['comps', 'finder'])
            for (let [fn, runs] of Object.entries(o)) {
                assert.deepStrictEqual(Object.keys(runs), ['sorted', 'reverse', 'rotate'])
                assert.ok(runs.sorted.calls.length > 2, `${fn} 須有評估(鑑別前提)`)
                for (let [tag, { given, calls }] of Object.entries(runs)) {
                    assert.strictEqual(JSON.stringify(given) === JSON.stringify([...given].sort()), tag === 'sorted', `${fn} ${tag} 前提: 除對照外皆未排序`)
                    assert.deepStrictEqual(calls, runs.sorted.calls, `${fn} ${tag}`)
                }
            }
        })

    })

})
