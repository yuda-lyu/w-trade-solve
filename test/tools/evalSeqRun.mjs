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

//S3 存檔前重跑之等效年化低於評估核心(重跑寫入較低之值): 既有28%, 序列A(核心30%、重跑25%),A,B(核心27%、重跑27%)
let seed28 = { seq: [Z], extra: { funRunStrategyCustom: coreOf({ '0.9': sm('28.00%') }) } }
out.s3 = await pair('s3', [A, A, B], {
    useRunStrategyBeforeSave: true,
    funRunStrategyCustom: coreOf({ '0.1': sm('30.00%'), '0.2': sm('27.00%') }),
    funRunStrategyCustomBeforeSave: coreOf({ '0.1': sm('25.00%'), '0.2': sm('27.00%') }, 'save'),
}, { seed: seed28 })

//S3b 同S3而序列為A,B,A: A寫入25%(低於既有28%)後, B(27%)須依寫入之25%比較而讀檔、覆寫(不以先前讀得之28%為下界), 其後之A(30%)又覆寫為重跑之25%
out.s3b = await pair('s3b', [A, B, A], {
    useRunStrategyBeforeSave: true,
    funRunStrategyCustom: coreOf({ '0.1': sm('30.00%'), '0.2': sm('27.00%') }),
    funRunStrategyCustomBeforeSave: coreOf({ '0.1': sm('25.00%'), '0.2': sm('27.00%') }, 'save'),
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

//S7 存檔前重跑之等效年化與核心相同而勝率不同(適應值不同): 序列A,A; 首次回傳重跑之適應值, 重複者回傳核心之適應值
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

//S8h 本次已寫過(A 20%)而其後寫入帶toJSON之摘要(B記憶體內50%、寫出10%): 下界須改為寫出之10%(不沿用20%亦不取50%), C(15%)讀檔得10%而覆寫: 序列A,B,C
let smB = () => {
    let s = sm('50.00%')
    s.toJSON = () => sm('10.00%')
    return s
}
out.s8h = await run('s8h', [A, B, C], { funRunStrategyCustom: coreOf({ '0.1': sm('20.00%'), '0.2': smB, '0.3': sm('15.00%') }) })

//S8f 寫出之summary不含該欄(類別實例, 欄位為原型之存取器: 序列化不含之): 序列A,B(同一檔), B須讀檔而拒寫(E_PARSE)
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

//S8g 同S8f而該欄為摘要自有但不可列舉之屬性(序列化亦不含之)
let smHidden = (v) => () => {
    let s = sm('0%')
    delete s.rEquivalentCumuProfitOrLossFinalNormYear
    return Object.defineProperty(s, 'rEquivalentCumuProfitOrLossFinalNormYear', { value: v, enumerable: false })
}
out.s8g = await run('s8g', [A, B], { funRunStrategyCustom: coreOf({ '0.1': smHidden('50.00%'), '0.2': smHidden('20.00%') }) })

//S8i 本次已記(A 20%)而其後寫出之summary不含該欄(B記憶體內30%): 先前記之值須刪除, C(15%)須讀檔而拒寫(E_PARSE): 序列A,B,C
out.s8i = await run('s8i', [A, B, C], { funRunStrategyCustom: coreOf({ '0.1': sm('20.00%'), '0.2': smHidden('30.00%'), '0.3': sm('15.00%') }) })

//S8j 該欄為自有可列舉之存取器且逐次讀取交替回'10.00%'、'50.00%'(寫出之值10%, 寫出後再讀得50%): 下界須取自寫出之內容, B(20%)覆寫: 序列A,B
let smAlt = () => {
    let n = 0
    return Object.defineProperty(sm('0%'), 'rEquivalentCumuProfitOrLossFinalNormYear', {
        enumerable: true,
        get() {
            n++
            return n % 2 === 1 ? '10.00%' : '50.00%'
        },
    })
}
out.s8j = await run('s8j', [A, B], { funRunStrategyCustom: coreOf({ '0.1': smAlt, '0.2': sm('20.00%') }) })

//S9 鍵之串接為單射: [0.1,0.21,10.1]與[0.1,0.2,110.1]之各元素字串直接相連皆為'0.10.2110.1', 須為不同之組(勝率皆未達thRWin 0.5, 適應值不同)
let P = [0.1, 0.21, 10.1]
let Q = [0.1, 0.2, 110.1]
out.s9 = await run('s9', [P, Q, P, Q], { thRWin: 0.5, funRunStrategyCustom: coreOf({ '0.1': sm('20.00%', '40.00%'), '100.1': sm('10.00%', '30.00%') }) })

//S10 元素非number之陣列不記憶(照常評估): 序列A(數值), A之各元素改為數字字串者兩次; 數字字串與數值之String相同, 若記憶則誤用A之結果
let As = A.map((x) => String(x))
out.s10 = await run('s10', [A, As, As], { thRWin: 0.5, funRunStrategyCustom: coreOf({ '0.1': sm('20.00%', '40.00%') }) })

//S11 opt之各鍵於一次呼叫內只讀取一次, 傳給最佳化函數者之鍵(含Symbol鍵; 順序)與{ ...opt }相同、值為讀得之值:
//  各鍵為存取器(第1次回傳該值, 其後回傳記號字串), uIni置於原型(estimKeys照常讀取繼承之鍵, 傳給最佳化函數者不含之), hidden為不可列舉之鍵(不讀取、不傳)
let nRead = {}
let first = {}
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
    sameValues: keysGot.map((k) => [String(k), got11[k] === first[String(k)]]),
    uIniOfFile: Object.values(readFiles(path.resolve(fdSt, 's11'))).map((c) => c.settings.uIni),
}

console.log(JSON.stringify(out))
