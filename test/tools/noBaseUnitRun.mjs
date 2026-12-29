//子行程(測試用): 掛上noBaseUnitHook後載入本套件, 結果以一行JSON輸出
//  node test/tools/noBaseUnitRun.mjs <暫存夾> [missing|stub]
//  missing: 確認鉤子擋下buildBaseUnitNotional.mjs後載入本套件之聚合入口, 輸出其結果('loaded'或錯誤碼)
//  stub: buildBaseUnitNotional之回傳之unit換成固定之另一組值, 給opt.unit求解一次並輸出各策略檔之settings.unit
//  module.register需Node >= 20.6(或18.19), 由呼叫端之測試先判定
import fs from 'fs'
import path from 'path'
import { register } from 'module'

let fdTmp = process.argv[2]
let mode = process.argv[3] || 'missing'
register('./noBaseUnitHook.mjs', { parentURL: import.meta.url, data: { mode } })

let out = { mode }

//codeOf, 載入模組之結果: 成功為'loaded', 失敗為錯誤碼
let codeOf = async (specifier) => {
    try {
        await import(specifier)
        return 'loaded'
    }
    catch (err) {
        return err.code
    }
}

if (mode === 'missing') {
    out.hook = await codeOf('w-trade-backtest/src/buildBaseUnitNotional.mjs') === 'ERR_MODULE_NOT_FOUND' ? 'blocked' : 'real'
    out.load = await codeOf('../../src/WTradeSolve.mjs')
}

//stub: 替身回傳之unit與輸入之轉型結果不同; 落地之settings.unit須取自其回傳(記錄欄原樣保留), 以官方回測重放亦照常
if (mode === 'stub') {
    let m = await import('w-trade-backtest/src/buildBaseUnitNotional.mjs')
    out.hook = m.default({ rule: { stepSize: 0.001, minQty: 0.001, minNotional: 20 } }, 'unit').unit.rule.stepSize === 0.01 ? 'stub' : 'real'

    let { default: estimKeys } = await import('../../src/estimKeys.mjs')
    let { default: ott } = await import('w-trade-backtest/src/ott.mjs')
    let { buildFdData } = await import('../unit-setup.mjs')

    let keys = ['btc_4hr_ma_1day']
    let d = buildFdData(fdTmp, 'nobu', keys, { n: 30 })
    let opt = { thsTp: [3], thsSl: [2], thNumTrade: 1, thRWin: 0, thREquivalentCumuProfitOrLossFinalNormYear: -1e9, Np: 6, NContiguous: 3, UseRepeat: false, UseImmigration: false }
    let fdS = path.resolve(fdTmp, 'nobu', 'stub')
    await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, fdS, { ...opt, unit: { rule: { stepSize: 0.001, minQty: 0.001, minNotional: 20, asOf: '2026-01-01T00:00:00', source: 'exchangeInfo' }, buffer: '0.1', units: '2', note: 'keep' } })
    let fns = fs.readdirSync(fdS)
    out.nFiles = fns.length
    out.settingsUnits = fns.map((fn) => JSON.parse(fs.readFileSync(path.resolve(fdS, fn), 'utf8')).settings.unit)
}

console.log(JSON.stringify(out))
