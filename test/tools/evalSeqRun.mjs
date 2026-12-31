//子行程(測試用): 掛上evalSeqHook後載入本套件, 以替身最佳化函數依序評估指定之設計變數組, 執行unit-estimKeysPerf之各情境, 結果以最後一行JSON輸出
//  node test/tools/evalSeqRun.mjs <暫存夾>
//  module.register需Node >= 20.6(或18.19), 由呼叫端之測試先判定
//  各情境以「陣列」(可記憶)與「類陣列物件」(非陣列, 不記憶, 每次照常評估)各送入同一序列: 後者即每次皆評估之對照, 兩者之回傳值、日誌與策略檔須相同
import fs from 'fs'
import path from 'path'
import { register } from 'module'

let fdTmp = process.argv[2]
register('./evalSeqHook.mjs', { parentURL: import.meta.url })

let { default: estimKeys } = await import('../../src/estimKeys.mjs')
let { default: ott } = await import('w-trade-backtest/src/ott.mjs')
let { buildFdData } = await import('../unit-setup.mjs')
let mOml = await import('w-optimization/src/omlPSO.mjs')

let out = { hook: mOml.isStub === true ? 'stub' : 'real' }
let keys = ['btc_4hr_ma_1day']
let d = buildFdData(fdTmp, 'seq', keys, { n: 30 })
let fdSt = path.resolve(fdTmp, 'st')

//cnt, 策略資料夾內策略檔(.json)之讀取(readFileSync)與寫入(renameSync之目標)次數, 及各次寫出檔內之等效年化(改名前之暫存檔內容); wsemi之fs函數於呼叫時取用同一物件, 故替換其屬性即可計數
let cnt = { read: 0, write: 0, written: [] }
let isSt = (p) => {
    let a = path.resolve(String(p)).toLowerCase()
    return a.startsWith(fdSt.toLowerCase() + path.sep) && a.endsWith('.json')
}
let readOrig = fs.readFileSync
let renameOrig = fs.renameSync
fs.readFileSync = function (p, ...args) {
    if (isSt(p)) {
        cnt.read++
    }
    return readOrig.call(this, p, ...args)
}
fs.renameSync = function (a, b, ...args) {
    if (isSt(b)) {
        cnt.write++
        let c = JSON.parse(readOrig(a, 'utf8'))
        cnt.written.push(c.summary ? (c.summary.rEquivalentCumuProfitOrLossFinalNormYear ?? null) : null)
    }
    return renameOrig.call(this, a, b, ...args)
}

//X, 設計變數組[止損, 止盈, key之解值]: thsSl [2]、thsTp [3], key之門檻th為'>'(解值th+10)
let X = (th) => [0.02, 0.03, th + 10]

//sm, 替身摘要(numTrade 30之級距為12、10之級距為11)
let sm = (rEq, rWin = '60.00%', numTrade = 30) => ({ numTrade, rWin, uEquityFinal: 1200, rEquivalentCumuProfitOrLossFinalNormYear: rEq })

//calls, 評估核心與存檔前重跑之呼叫次數
let calls = { core: 0, save: 0 }
let coreOf = (tab, tag = 'core') => async ({ strategy }) => {
    calls[tag]++
    let s = tab[String(strategy.conds[0].th)]
    return { summary: typeof s === 'function' ? s() : { ...s } }
}

//optBase, 三門檻: 交易次數 >= 1、勝率 >= thRWin(預設0, 情境可另給)、等效年化不設限
let optBase = { thsTp: [3], thsSl: [2], thNumTrade: 1, thRWin: 0, thREquivalentCumuProfitOrLossFinalNormYear: -1e9 }

//readFiles, 策略夾內各策略檔之內容(去掉solve.timeSolved), 依檔名排序
let readFiles = (fd) => {
    if (!fs.existsSync(fd)) {
        return {}
    }
    let r = {}
    for (let fn of fs.readdirSync(fd).sort()) {
        let c = JSON.parse(readOrig(path.resolve(fd, fn), 'utf8'))
        if (c.solve) {
            delete c.solve.timeSolved
        }
        r[fn] = c
    }
    return r
}

//call, 以指定序列呼叫estimKeys一次(like為true時送類陣列物件)
let call = async (fd, seq, extra, like = false) => {
    globalThis.__evalSeq = seq.map((xs) => like ? Object.assign({ length: xs.length }, xs) : xs.slice())
    globalThis.__evalOut = null
    let r = 'resolved'
    let code = null
    try {
        await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, fd, { ...optBase, ...extra })
    }
    catch (err) {
        r = err.message
        code = err.code || null
    }
    return { r, code, outs: globalThis.__evalOut }
}

//run, 清空(或保留)策略夾、可先以seed寫出既有策略檔, 再以序列呼叫一次並記錄
let run = async (tag, seq, extra = {}, flags = {}) => {
    let fd = path.resolve(fdSt, tag)
    if (!flags.keep) {
        fs.rmSync(fd, { recursive: true, force: true })
    }
    if (flags.seed) {
        await call(fd, flags.seed.seq, flags.seed.extra)
    }
    calls.core = 0
    calls.save = 0
    cnt.read = 0
    cnt.write = 0
    cnt.written = []
    let logs = []
    let logOrig = console.log
    console.log = (...args) => {
        logs.push(JSON.stringify(args))
    }
    let c = null
    try {
        c = await call(fd, seq, extra, flags.like === true)
    }
    finally {
        console.log = logOrig
    }
    return { ...c, core: calls.core, save: calls.save, read: cnt.read, write: cnt.write, written: cnt.written, logs, files: readFiles(fd) }
}

//pair, 同一情境之記憶(陣列)與對照(類陣列物件)
let pair = async (tag, seq, extra = {}, flags = {}) => {
    return {
        memo: await run(tag, seq, extra, flags),
        each: await run(tag, seq, extra, { ...flags, like: true }),
    }
}

let A = X(0.1)
let B = X(0.2)
let C = X(0.3)
let D = X(0.4)
let Z = X(0.9) //seed用

//S1 重複而未達門檻(勝率40%、30%、20% < thRWin 0.5): 序列A,B,A,A,B,C,A
out.s1 = await pair('s1', [A, B, A, A, B, C, A], { thRWin: 0.5, funRunStrategyCustom: coreOf({ '0.1': sm('20.00%', '40.00%'), '0.2': sm('15.00%', '30.00%'), '0.3': sm('10.00%', '20.00%') }) })

//S2 重複而達門檻(A 20%先寫入, B 10%不覆寫, C勝率40%未達), 開日誌: 序列A,B,A,C,B,A
out.s2 = await pair('s2', [A, B, A, C, B, A], { thRWin: 0.5, useShowLog: true, funRunStrategyCustom: coreOf({ '0.1': sm('20.00%'), '0.2': sm('10.00%'), '0.3': sm('30.00%', '40.00%') }) })

//S3 存檔前重跑之等效年化低於評估核心與既有策略(不寫): 既有28%, 序列A(核心30%、重跑25%),A,B(核心27%、重跑27%)
let seed28 = { seq: [Z], extra: { funRunStrategyCustom: coreOf({ '0.9': sm('28.00%') }) } }
out.s3 = await pair('s3', [A, A, B], {
    useRunStrategyBeforeSave: true,
    funRunStrategyCustom: coreOf({ '0.1': sm('30.00%'), '0.2': sm('27.00%') }),
    funRunStrategyCustomBeforeSave: coreOf({ '0.1': sm('25.00%'), '0.2': sm('27.00%') }, 'save'),
}, { seed: seed28 })

//S3b 下界取寫入之重跑值而非核心之值: 既有28%, 序列A(核心30%、重跑29%: 寫入29%),B(核心29.5%、重跑27%: 高於29%而重跑, 不寫),C(核心28.5%: 不高於29%, 不重跑),A(核心30%仍高於29%, 照常評估與重跑, 重跑29%不較佳而不寫)
out.s3b = await pair('s3b', [A, B, C, A], {
    useRunStrategyBeforeSave: true,
    funRunStrategyCustom: coreOf({ '0.1': sm('30.00%'), '0.2': sm('29.50%'), '0.3': sm('28.50%') }),
    funRunStrategyCustomBeforeSave: coreOf({ '0.1': sm('29.00%'), '0.2': sm('27.00%'), '0.3': sm('99.00%') }, 'save'),
}, { seed: seed28 })

//S4 存檔前重跑跨級距且新檔名已有更佳者(不寫), 原檔名本無檔: 既有級距11之50%, 序列A,A(核心級距12之30%、重跑級距11之33%)
let seed50lv11 = { seq: [Z], extra: { funRunStrategyCustom: coreOf({ '0.9': sm('50.00%', '60.00%', 10) }) } }
out.s4 = await pair('s4', [A, A], {
    useRunStrategyBeforeSave: true,
    funRunStrategyCustom: coreOf({ '0.1': sm('30.00%') }),
    funRunStrategyCustomBeforeSave: coreOf({ '0.1': sm('33.00%', '60.00%', 10) }, 'save'),
}, { seed: seed50lv11 })

//S5 記憶只在同一次呼叫內: 同一策略夾連續兩次呼叫, 各為序列A,A
let core5 = { funRunStrategyCustom: coreOf({ '0.1': sm('20.00%') }) }
out.s5 = [await run('s5', [A, A], core5), await run('s5', [A, A], core5, { keep: true })]

//S6 -0與0為不同之鍵: 序列[0,…]與[-0,…](止損之解值), 評估核心記錄所收止損是否為-0
let negs = []
let core6 = async ({ strategy }) => {
    calls.core++
    negs.push(Object.is(strategy.settings.rStopLoss, -0))
    return { summary: sm('20.00%') }
}
out.s6 = await run('s6', [[0, 0.03, 10.1], [-0, 0.03, 10.1], [0, 0.03, 10.1]], { funRunStrategyCustom: core6 })
out.s6.negs = negs

//S7 存檔前重跑之等效年化與核心相同而勝率不同(適應值不同): 序列A,A; 首次與重複者皆回傳核心之適應值, 重跑之適應值只寫入檔內
out.s7 = await pair('s7', [A, A], {
    useRunStrategyBeforeSave: true,
    funRunStrategyCustom: coreOf({ '0.1': sm('20.00%', '60.00%') }),
    funRunStrategyCustomBeforeSave: coreOf({ '0.1': sm('20.00%', '70.00%') }, 'save'),
})

//S8a 既有較佳(60%, 同口徑): 序列A 20%、B 30%、C 65%、D 40%、E 65%(與已知之值相等)(皆不重複, 同一檔)
let E = X(0.5)
let seed60 = { seq: [Z], extra: { funRunStrategyCustom: coreOf({ '0.9': sm('60.00%') }) } }
out.s8a = await run('s8a', [A, B, C, D, E], { funRunStrategyCustom: coreOf({ '0.1': sm('20.00%'), '0.2': sm('30.00%'), '0.3': sm('65.00%'), '0.4': sm('40.00%'), '0.5': sm('65.00%') }) }, { seed: seed60 })

//S8b 既有檔之時間口徑不同(span, 90%): 序列A 20%(口徑不同而覆寫)、B 10%
let seedSpan = { seq: [Z], extra: { intervalSec: 14400, timeBasis: 'span', funRunStrategyCustom: coreOf({ '0.9': sm('90.00%') }) } }
out.s8b = await run('s8b', [A, B], { funRunStrategyCustom: coreOf({ '0.1': sm('20.00%'), '0.2': sm('10.00%') }) }, { seed: seedSpan })

//S8c 寫入之等效年化不可解讀(數值0.3而非百分比字串; p2r為0、門檻不設限故入庫): 序列A,B(同一檔), B須讀檔而拒寫(E_PARSE)
out.s8c = await run('s8c', [A, B], { funRunStrategyCustom: coreOf({ '0.1': sm(0.3), '0.2': sm(0.4) }) })

//S8d 摘要帶toJSON(寫出之等效年化10%, 記憶體內為50%): 序列A,B(B 20%, 同一檔), 下界取寫出之10%, B須讀檔得10%而覆寫
let smJson = () => {
    let s = sm('50.00%')
    s.toJSON = () => sm('10.00%')
    return s
}
out.s8d = await run('s8d', [A, B], { funRunStrategyCustom: coreOf({ '0.1': smJson, '0.2': sm('20.00%') }) })

//S8e 既有檔之時間口徑不同(span, 90%, 級距12)而存檔前重跑換檔名(級距11): 序列A(核心級距12之30%、重跑級距11之33%), B(核心與重跑皆級距12之20%)
//  A讀原檔名(口徑不同而判可寫)後改寫級距11之檔, 原檔名未寫; B須再讀原檔名(口徑不同之值不作下界)而覆寫
out.s8e = await run('s8e', [A, B], {
    useRunStrategyBeforeSave: true,
    funRunStrategyCustom: coreOf({ '0.1': sm('30.00%'), '0.2': sm('20.00%') }),
    funRunStrategyCustomBeforeSave: coreOf({ '0.1': sm('33.00%', '60.00%', 10), '0.2': sm('20.00%') }, 'save'),
}, { seed: seedSpan })

//S8h 本次已寫過(A 20%)而其後之摘要帶toJSON(B記憶體內50%、寫出10%): 以寫出之10%比較而不寫, C(15%)亦不較20%佳而不寫: 序列A,B,C
let smB = () => {
    let s = sm('50.00%')
    s.toJSON = () => sm('10.00%')
    return s
}
out.s8h = await run('s8h', [A, B, C], { funRunStrategyCustom: coreOf({ '0.1': sm('20.00%'), '0.2': smB, '0.3': sm('15.00%') }) })

//S8f 寫出之summary不含各欄(類別實例, 欄位為原型之存取器: 序列化不含之): 交易次數解讀為0而未達門檻(1), 皆不寫: 序列A,B
class SmProto {
    constructor(v) {
        this.v_ = v
    }

    get numTrade() {
        return 30
    }

    get rWin() {
        return '60.00%'
    }

    get uEquityFinal() {
        return 1200
    }

    get rEquivalentCumuProfitOrLossFinalNormYear() {
        return this.v_
    }
}
out.s8f = await run('s8f', [A, B], { funRunStrategyCustom: coreOf({ '0.1': () => new SmProto('50.00%'), '0.2': () => new SmProto('20.00%') }) })

//S8g 寫出之summary只缺等效年化欄(摘要自有但不可列舉之屬性, 序列化不含之; 解讀為0, 門檻不設限故入庫): 序列A,B(同一檔), B須讀檔而拒寫(E_PARSE)
let smHidden = (v) => () => {
    let s = sm('0%')
    delete s.rEquivalentCumuProfitOrLossFinalNormYear
    return Object.defineProperty(s, 'rEquivalentCumuProfitOrLossFinalNormYear', { value: v, enumerable: false })
}
out.s8g = await run('s8g', [A, B], { funRunStrategyCustom: coreOf({ '0.1': smHidden('50.00%'), '0.2': smHidden('20.00%') }) })

//S8i 本次已記(A -5%)而其後寫出之summary不含該欄(B記憶體內30%, 寫出者解讀為0, 較-5%佳而覆寫): 先前記之值須刪除, C(-6%, 低於先前記之-5%)須讀檔而拒寫(E_PARSE): 序列A,B,C
out.s8i = await run('s8i', [A, B, C], { funRunStrategyCustom: coreOf({ '0.1': sm('-5.00%'), '0.2': smHidden('30.00%'), '0.3': sm('-6.00%') }) })

//S8j 該欄為自有可列舉之存取器, 逐次讀取交替回'10.00%'與'50.00%'(兩案之起始值相反, 故寫出之值必為一案10%、一案50%): 其後之比較須依寫出之值, B(20%)只覆寫寫出10%者: 序列A,B
let smAlt = (vs) => () => {
    let n = 0
    return Object.defineProperty(sm('0%'), 'rEquivalentCumuProfitOrLossFinalNormYear', {
        enumerable: true,
        get() {
            n++
            return vs[(n - 1) % 2]
        },
    })
}
out.s8j = []
for (let [i, vs] of [['10.00%', '50.00%'], ['50.00%', '10.00%']].entries()) {
    out.s8j.push(await run(`s8j-${i}`, [A, B], { funRunStrategyCustom: coreOf({ '0.1': smAlt(vs), '0.2': sm('20.00%') }) }))
}

//S9 鍵之串接為單射: [0.1,0.21,10.1]與[0.1,0.2,110.1]之各元素字串直接相連皆為'0.10.2110.1', 須為不同之組(勝率皆未達thRWin 0.5, 適應值不同)
let P = [0.1, 0.21, 10.1]
let Q = [0.1, 0.2, 110.1]
out.s9 = await run('s9', [P, Q, P, Q], { thRWin: 0.5, funRunStrategyCustom: coreOf({ '0.1': sm('20.00%', '40.00%'), '100.1': sm('10.00%', '30.00%') }) })

//S10 元素非number之陣列不記憶(照常評估): 序列A(數值), A之各元素改為數字字串者兩次; 數字字串與數值之String相同, 若記憶則誤用A之結果
let As = A.map((x) => String(x))
out.s10 = await run('s10', [A, As, As], { thRWin: 0.5, funRunStrategyCustom: coreOf({ '0.1': sm('20.00%', '40.00%') }) })

//RR(WS-FW-10) 存檔前重跑後, 是否寫入以重跑之摘要判: 序列A一次(開日誌), core為評估核心之摘要、save為存檔前重跑之摘要, 門檻為交易次數5、勝率0.5、等效年化0.15
//  old為既有策略檔之摘要(未給為無既有檔), 級距12為交易次數30、級距11為10
let seedOf = (s) => ({ seq: [Z], extra: { funRunStrategyCustom: coreOf({ '0.9': s }) } })
let ths = { thNumTrade: 5, thRWin: 0.5, thREquivalentCumuProfitOrLossFinalNormYear: 0.15 }
let rerun = async (tag, old, core, save, extra = {}) => {
    let r = await run(`rr-${tag}`, [A], {
        ...ths,
        useShowLog: true,
        useRunStrategyBeforeSave: true,
        funRunStrategyCustom: coreOf({ '0.1': core }),
        funRunStrategyCustomBeforeSave: typeof save === 'function' ? save : coreOf({ '0.1': save }, 'save'),
        ...extra,
    }, old === null ? {} : { seed: seedOf(old) })
    return {
        r: r.r,
        core: r.core,
        save: r.save,
        write: r.write,
        logs: r.logs.map((l) => JSON.parse(l)).filter((a) => String(a[0]).startsWith('覆寫較差策略') || String(a[0]).startsWith('警告')).map((a) => a.slice(0, 2)),
        files: Object.values(r.files).map((c) => [c.levelNumTrade, c.summary.rEquivalentCumuProfitOrLossFinalNormYear]).sort((a, b) => a[0] - b[0]),
    }
}
let smLv11 = (rEq, rWin = '60.00%') => sm(rEq, rWin, 10)
let rr = {}

//同級距: 既有25%, 核心30%, 重跑較差、同值、較佳
rr.worse = await rerun('worse', sm('25.00%'), sm('30.00%'), sm('20.00%'))
rr.equal = await rerun('equal', sm('25.00%'), sm('30.00%'), sm('25.00%'))
rr.better = await rerun('better', sm('25.00%'), sm('30.00%'), sm('28.00%'))
rr.higher = await rerun('higher', sm('25.00%'), sm('30.00%'), sm('40.00%'))
rr.same = await rerun('same', sm('25.00%'), sm('30.00%'), sm('30.00%'))

//跨級距(核心級距12、重跑級距11): 既有為級距11之25%, 級距12無檔
rr.lvWorse = await rerun('lvWorse', smLv11('25.00%'), sm('30.00%'), smLv11('20.00%'))
rr.lvEqual = await rerun('lvEqual', smLv11('25.00%'), sm('30.00%'), smLv11('25.00%'))
rr.lvBetter = await rerun('lvBetter', smLv11('25.00%'), sm('30.00%'), smLv11('28.00%'))
rr.lvNone = await rerun('lvNone', null, sm('30.00%'), smLv11('28.00%'))

//預查仍用核心之成績: 既有25%, 核心24%不較佳而不重跑(重跑若執行為40%)
rr.skip = await rerun('skip', sm('25.00%'), sm('24.00%'), sm('40.00%'))

//重跑未達各門檻(無既有檔; 核心三門檻皆達): 交易次數4、勝率49%、等效年化14%, 恰等於門檻者達標
rr.thNum = await rerun('thNum', null, sm('30.00%'), sm('28.00%', '60.00%', 4))
rr.thWin = await rerun('thWin', null, sm('30.00%'), sm('28.00%', '49.00%'))
rr.thEq = await rerun('thEq', null, sm('30.00%'), sm('14.00%'))
rr.thAt = await rerun('thAt', null, sm('30.00%'), sm('15.00%', '50.00%', 5))
rr.thLv = await rerun('thLv', smLv11('10.00%'), sm('30.00%'), smLv11('28.00%', '49.00%')) //跨級距而未達門檻: 較既有(10%)佳仍不寫

//重跑之成績無法解讀(空字串、非數字; 皆解讀為0, 同評估核心者)
rr.eqEmpty = await rerun('eqEmpty', null, sm('30.00%'), sm(''))
rr.eqText = await rerun('eqText', null, sm('30.00%'), sm('x%'))
rr.eqNum = await rerun('eqNum', null, sm('30.00%'), sm(0.9))
rr.winEmpty = await rerun('winEmpty', null, sm('30.00%'), sm('28.00%', ''))
rr.eqEmptyLoose = await rerun('eqEmptyLoose', sm('25.00%'), sm('30.00%'), sm(''), { thREquivalentCumuProfitOrLossFinalNormYear: -1 })

//重跑期間他寫入者把既有之25%換為29%: 核心30%較佳而重跑28%不較佳, 不寫
rr.other = await rerun('other', sm('25.00%'), sm('30.00%'), async () => {
    calls.save++
    let fd = path.resolve(fdSt, 'rr-other')
    let fp = path.resolve(fd, fs.readdirSync(fd)[0])
    let c = JSON.parse(readOrig(fp, 'utf8'))
    c.summary.rEquivalentCumuProfitOrLossFinalNormYear = '29.00%'
    fs.writeFileSync(fp, JSON.stringify(c), 'utf8')
    return { summary: sm('28.00%') }
})

//既有檔之時間口徑不同(span): 重跑未達門檻者不覆寫亦不印警告, 達門檻者以本次口徑覆寫並印一次警告
let seedSpanRr = { seq: [Z], extra: { intervalSec: 14400, timeBasis: 'span', funRunStrategyCustom: coreOf({ '0.9': sm('90.00%') }) } }
let rerunSpan = async (tag, save) => {
    let r = await run(`rr-${tag}`, [A], { ...ths, useShowLog: true, useRunStrategyBeforeSave: true, funRunStrategyCustom: coreOf({ '0.1': sm('30.00%') }), funRunStrategyCustomBeforeSave: coreOf({ '0.1': save }, 'save') }, { seed: seedSpanRr })
    return {
        write: r.write,
        nWarn: r.logs.filter((l) => String(JSON.parse(l)[0]).startsWith('警告')).length,
        files: Object.values(r.files).map((c) => [c.summary.rEquivalentCumuProfitOrLossFinalNormYear, 'timeBasis' in c.settings]),
    }
}
rr.spanFail = await rerunSpan('spanFail', sm('14.00%'))
rr.spanPass = await rerunSpan('spanPass', sm('16.00%'))

out.rr = rr

//SO(WS-FW-11) 判斷與寫入之摘要同源: 摘要帶toJSON(記憶體內為mem、寫出為js), 各案皆跑'rerun'(評估核心30%, 存檔前重跑回傳該摘要)與'direct'(無重跑, 評估核心回傳該摘要)兩路徑, 序列A,A(開日誌)
//  old為既有策略檔之等效年化(null為無既有檔), 門檻為交易次數5、勝率0.5、等效年化0.15(情境可另給)
let smOut = (mem, js) => () => ({ ...mem, toJSON: () => js })
let same = async (tag, old, summary, extra = {}) => {
    let r = {}
    for (let path_ of ['rerun', 'direct']) {
        let base = { ...ths, useShowLog: true, ...extra }
        let opt = path_ === 'rerun' ? { ...base, useRunStrategyBeforeSave: true, funRunStrategyCustom: coreOf({ '0.1': sm('30.00%') }), funRunStrategyCustomBeforeSave: coreOf({ '0.1': summary }, 'save') } : { ...base, funRunStrategyCustom: coreOf({ '0.1': summary }) }
        let c = await run(`so-${tag}-${path_}`, [A, A], opt, old === null ? {} : { seed: seedOf(sm(old)) })
        r[path_] = {
            r: c.r,
            code: c.code,
            outs: c.outs,
            save: c.save,
            write: c.write,
            logs: c.logs.map((l) => JSON.parse(l)).filter((a) => String(a[0]).startsWith('覆寫較差策略')).map((a) => a[1]),
            files: Object.entries(c.files).map(([fn, o]) => ({ fn, numTrade: o.numTrade, levelNumTrade: o.levelNumTrade, tkid: o.tkid, fitness: o.fitness, summary: o.summary })),
        }
    }
    return r
}
let so = {}
so.same = await same('same', '25.00%', smOut(sm('28.00%'), sm('28.00%'))) //對照: 兩者相同
so.cmpLow = await same('cmpLow', '25.003%', smOut(sm('25.004%'), sm('25.00%'))) //記憶體內較既有佳, 寫出者較差
so.cmpHigh = await same('cmpHigh', '28.00%', smOut(sm('26.00%'), sm('40.00%'))) //記憶體內較既有差, 寫出者較佳
so.thEq = await same('thEq', null, smOut(sm('25.004%'), sm('25.00%')), { thREquivalentCumuProfitOrLossFinalNormYear: 0.25002 }) //寫出者未達等效年化門檻
so.thWin = await same('thWin', null, smOut(sm('28.00%', '60.00%'), sm('28.00%', '40.00%'))) //寫出者未達勝率門檻
so.thNum = await same('thNum', null, smOut(sm('28.00%'), sm('28.00%', '60.00%', 4))) //寫出者未達交易次數門檻
so.derive = await same('derive', null, smOut(sm('28.00%'), { ...sm('27.00%', '55.00%', 10), uEquityFinal: 900 })) //檔名、交易次數、級距、tkid與適應值
so.bigint = await same('bigint', '25.00%', { ...sm('20.00%'), x: 1n }) //無法序列化且記憶體內較既有差
so.jsonNull = await same('jsonNull', null, smOut(sm('28.00%'), null)) //寫出者為null
so.jsonText = await same('jsonText', null, smOut(sm('28.00%'), 'PROBE')) //寫出者為字串

//重跑之摘要各欄只讀取一次(序列化時): 該欄逐次回不同值, 首次25%(不優於既有28%而不寫)或首次40%(覆寫)
let nGet = 0
let smSeq = (vs) => () => {
    nGet = 0
    return Object.defineProperty(sm('0%'), 'rEquivalentCumuProfitOrLossFinalNormYear', {
        enumerable: true,
        get() {
            nGet++
            return vs[Math.min(nGet, vs.length) - 1]
        },
    })
}
so.once = []
for (let [i, vs] of [['25.00%', '40.00%'], ['40.00%', '25.00%']].entries()) {
    let c = await run(`so-once-${i}`, [A], { ...ths, useShowLog: true, useRunStrategyBeforeSave: true, funRunStrategyCustom: coreOf({ '0.1': sm('30.00%') }), funRunStrategyCustomBeforeSave: coreOf({ '0.1': smSeq(vs) }, 'save') }, { seed: seedOf(sm('28.00%')) })
    so.once.push({ nGet, write: c.write, eq: Object.values(c.files).map((o) => o.summary.rEquivalentCumuProfitOrLossFinalNormYear) })
}
out.so = so

//S11 opt之各鍵於一次呼叫內只讀取一次, 傳給最佳化函數者之鍵(含Symbol鍵; 順序)與{ ...opt }相同、值為讀得之值:
//  各鍵為存取器(第1次回傳該值, 其後回傳記號字串), uIni置於原型(estimKeys照常讀取繼承之鍵, 傳給最佳化函數者不含之), hidden為不可列舉之鍵(不讀取、不傳)
let nRead = Object.create(null) //無原型, 使'__proto__'亦為一般鍵
let first = Object.create(null)
let defOnce = (target, k, v, enumerable = true) => {
    Object.defineProperty(target, k, {
        enumerable,
        get() {
            let name = String(k)
            nRead[name] = (nRead[name] || 0) + 1
            if (nRead[name] === 1) {
                first[name] = v
                return v
            }
            return `second:${name}`
        },
    })
}
let protoOpt = {}
defOnce(protoOpt, 'uIni', 700)
let opt11 = Object.create(protoOpt)
let sym = Symbol('sym11')
let vals11 = {
    methodOml: 'PSO',
    thsTp: [3],
    thsSl: [2],
    thNumTrade: 1,
    thRWin: 0,
    thREquivalentCumuProfitOrLossFinalNormYear: -1e9,
    funRunStrategyCustom: coreOf({ '0.1': sm('20.00%') }),
    useRunStrategyBeforeSave: false,
    funRunStrategyCustomBeforeSave: null,
    useShowLog: false,
    unit: null,
    thsCond: null,
    levelNumTradeBounds: null,
    intervalSec: null,
    timeBasis: null,
    provideData: null,
    Np: 8,
    zzUnknown: { a: 1 },
}
for (let [k, v] of Object.entries(vals11)) {
    defOnce(opt11, k, v)
}
defOnce(opt11, '__proto__', { b: 1 }) //自有之'__proto__'鍵: 照傳為自有鍵, 不改收到之物件之原型
defOnce(opt11, sym, 'symValue')
defOnce(opt11, 'hidden', 1, false)
globalThis.__evalSeq = [A.slice()]
globalThis.__evalOpt = null
await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, path.resolve(fdSt, 's11'), opt11)
let got11 = globalThis.__evalOpt
let nReadCall = { ...nRead } //呼叫期間之讀取次數(其後之核對另讀opt, 故先快照)
let keysWant = Reflect.ownKeys(opt11).filter((k) => Object.prototype.propertyIsEnumerable.call(opt11, k))
let keysGot = Reflect.ownKeys(got11 || {})
out.s11 = {
    nRead: nReadCall,
    keysWant: keysWant.map(String),
    keysGot: keysGot.map(String),
    protoKept: Object.getPrototypeOf(got11 || null) === Object.prototype,
    sameValues: keysGot.map((k) => [String(k), got11[k] === first[String(k)]]),
    uIniOfFile: Object.values(readFiles(path.resolve(fdSt, 's11'))).map((c) => c.settings.uIni),
}

console.log(JSON.stringify(out))
