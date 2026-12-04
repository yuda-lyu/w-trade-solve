//子行程(測試用): 掛上noBaseUnitHook後載入本套件, 結果以一行JSON輸出
//  node test/tools/noBaseUnitRun.mjs <暫存夾> [missing|nodefault|stub|oldunit]
//  missing: 先確認鉤子擋下兩檔, 未給opt.unit求解一次、給opt.unit求解一次; nodefault: 只給opt.unit求解一次
//  stub: buildBaseUnitNotional之回傳之unit換成固定之另一組值, 給opt.unit求解一次並輸出各策略檔之settings.unit
//  oldunit: 鉤子同missing; 未給opt.unit寫出一策略檔後於其settings加unit, 再以未給opt.unit求解(替身核心, 同tkid), 輸出拒寫之訊息、code與舊檔是否不變
//  module.register需Node >= 20.6(或18.19), 由呼叫端之測試先判定
import fs from 'fs'
import path from 'path'
import { register } from 'module'

let fdTmp = process.argv[2]
let mode = process.argv[3] || 'missing'
register('./noBaseUnitHook.mjs', { parentURL: import.meta.url, data: { mode: mode === 'oldunit' ? 'missing' : mode } })

let out = { mode }

//鉤子生效之前提
if (mode === 'missing' || mode === 'oldunit') {
    let blocked = 0
    for (let f of ['buildBaseUnitNotional', 'calcBaseUnitQuantity']) {
        try {
            await import(`w-trade-backtest/src/${f}.mjs`)
        }
        catch (err) {
            blocked++
        }
    }
    out.hook = blocked === 2 ? 'blocked' : `blocked ${blocked}`
}
else if (mode === 'stub') {
    let m = await import('w-trade-backtest/src/buildBaseUnitNotional.mjs')
    out.hook = m.default({ rule: { stepSize: 0.001, minQty: 0.001, minNotional: 20 } }, 'unit').unit.rule.stepSize === 0.01 ? 'stub' : 'real'
}
else {
    let m = await import('w-trade-backtest/src/buildBaseUnitNotional.mjs')
    out.hook = typeof m.default === 'undefined' ? 'nodefault' : `default ${typeof m.default}`
}

let W = (await import('../../src/WTradeSolve.mjs')).default
out.aggregate = typeof W.estimKeys
let { default: estimKeys } = await import('../../src/estimKeys.mjs')
let { default: ott } = await import('w-trade-backtest/src/ott.mjs')
let { buildFdData } = await import('../unit-setup.mjs')

let keys = ['btc_4hr_ma_1day']
let d = buildFdData(fdTmp, 'nobu', keys, { n: 30 })
let opt = { thsTp: [3], thsSl: [2], thNumTrade: 1, thRWin: 0, thREquivalentCumuProfitOrLossFinalNormYear: -1e9, Np: 6, NContiguous: 3, UseRepeat: false, UseImmigration: false }

if (mode === 'missing') {
    let m = await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, d.fdData, opt)
    out.noUnit = { stopExecutions: m.stopExecutions, nFiles: fs.readdirSync(d.fdData).length }
}

//oldunit: 舊檔含unit而解析檔取不到, 未給opt.unit之本次亦拒寫
if (mode === 'oldunit') {
    let core = (r) => async () => ({ summary: { numTrade: 30, rWin: '60.00%', uEquityFinal: 1200, rEquivalentCumuProfitOrLossFinalNormYear: r } })
    let fdO = path.resolve(fdTmp, 'nobu', 'old')
    let solve = (r) => estimKeys(ott, 'btc', 'BTCUSDT', '4hr', d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, fdO, { ...opt, funRunStrategyCustom: core(r) })
    await solve('20.00%')
    let fp = path.resolve(fdO, fs.readdirSync(fdO)[0])
    let o = JSON.parse(fs.readFileSync(fp, 'utf8'))
    o.settings.unit = { rule: { stepSize: 0.001, minQty: 0.001, minNotional: 20 } }
    let content = JSON.stringify(o)
    fs.writeFileSync(fp, content, 'utf8')
    let res = { message: 'resolved', code: null }
    try {
        await solve('99.00%')
    }
    catch (err) {
        res = { message: err.message, code: err.code }
    }
    out.oldUnit = { ...res, kept: fs.readFileSync(fp, 'utf8') === content, nFiles: fs.readdirSync(fdO).length }
    console.log(JSON.stringify(out))
    process.exit(0)
}

//stub: 替身回傳之unit與輸入之轉型結果不同; 落地之settings.unit須取自其回傳(記錄欄原樣保留), 以官方回測重放亦照常
if (mode === 'stub') {
    let fdS = path.resolve(fdTmp, 'nobu', 'stub')
    await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, fdS, { ...opt, unit: { rule: { stepSize: 0.001, minQty: 0.001, minNotional: 20, asOf: '2026-01-01T00:00:00', source: 'exchangeInfo' }, buffer: '0.1', units: '2', note: 'keep' } })
    let fns = fs.readdirSync(fdS)
    out.nFiles = fns.length
    out.settingsUnits = fns.map((fn) => JSON.parse(fs.readFileSync(path.resolve(fdS, fn), 'utf8')).settings.unit)
    console.log(JSON.stringify(out))
    process.exit(0)
}

let fdData2 = path.resolve(fdTmp, 'nobu', 'withUnit')
try {
    await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, fdData2, { ...opt, unit: { rule: { stepSize: 0.001, minQty: 0.001, minNotional: 20 } } })
    out.withUnit = 'resolved'
}
catch (err) {
    out.withUnit = err.message
}
out.withUnitFdData = fs.existsSync(fdData2)

//非物件之unit: 選項本身無效, 不因回測套件缺檔而報成缺檔(先於動態載入檢查)
if (mode === 'missing') {
    try {
        await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, path.resolve(fdTmp, 'nobu', 'badUnit'), { ...opt, unit: 'x' })
        out.badUnit = 'resolved'
    }
    catch (err) {
        out.badUnit = err.message
    }
}

console.log(JSON.stringify(out))
