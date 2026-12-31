import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import estimKeys from '../src/estimKeys.mjs'
import estimPicks from '../src/estimPicks.mjs'
import estimComps from '../src/estimComps.mjs'
import estimFinder from '../src/estimFinder.mjs'
import calcLevelNumTrade from '../src/calcLevelNumTrade.mjs'
import genStrategyFileName from '../src/genStrategyFileName.mjs'
import readStrategies from '../src/readStrategies.mjs'
import cont from '../src/cont.mjs'
import ott from 'w-trade-backtest/src/ott.mjs'
import { buildFdData, name, symbol, interval } from './unit-setup.mjs'
import { capped } from './tools/strategyFs.mjs'


//規格來源: sgud/rule/rulebook.md 之 WS-FW-08、WS-FW-09、WS-KN-03
//  WS-KN-03 estimKeys之任一key不可含tid之分隔字串(無法由tid還原各key), 含者以固定訊息拒絕
//  WS-FW-08 拒絕訊息為固定文字, 不含輸入值: 四個進入點之位置參數(`invalid <名稱>: must be …`)、calcLevelNumTrade之numTrade、覆寫前之雜湊碰撞
//  WS-FW-09 寫入策略檔之前(有存檔前重跑者為重跑結束之後), 於同一段同步程式內重讀同名檔並重做優劣比較, 其間他寫入者寫入之較佳策略不被覆寫


let fdTmp = path.resolve('./test/_tmp/rejectMessage')

let optQuick = {
    thNumTrade: 1,
    thRWin: 0,
    thREquivalentCumuProfitOrLossFinalNormYear: -1e9,
    thsTp: [3],
    thsSl: [2],
    Np: 8,
    NContiguous: 5,
    UseRepeat: false,
    UseImmigration: false,
}

let K1 = 'btc_4hr_ma_1day'
let K2 = 'ma_1day' //縮寫後與K1相同之tid
let d = null

let smOf = (rEq, nt = 30) => ({ summary: { numTrade: nt, rWin: '60.00%', uEquityFinal: 1200, rEquivalentCumuProfitOrLossFinalNormYear: rEq } })
let solve = (fdData, extra = {}, ks = [K1]) => estimKeys(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', ks, fdData, { ...optQuick, ...extra })
let fpOf = (fdData, ks = [K1], nt = 30) => path.resolve(fdData, genStrategyFileName(name, interval, 'long', ks, {}, { numTrade: nt }))
let rEqIn = (fp) => JSON.parse(fs.readFileSync(fp, 'utf8')).summary.rEquivalentCumuProfitOrLossFinalNormYear

//putOther, 模擬他寫入者: 以既有策略檔之內容改等效年化盈虧(與指定欄)後寫入同名檔
let putOther = (fp, text, rEq, patch = {}) => {
    let o = JSON.parse(text)
    o.summary.rEquivalentCumuProfitOrLossFinalNormYear = rEq
    fs.writeFileSync(fp, JSON.stringify({ ...o, ...patch }), 'utf8')
}


describe('拒絕訊息之固定文字與寫入前之重做比較', function() {

    before(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        d = buildFdData(fdTmp, 'data', [K1, K2], { n: 30 })
    })

    after(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
    })

    describe('WS-FW-08 拒絕訊息不含輸入值', function() {

        it('四個進入點之位置參數無效時之訊息為固定文字(任何值皆同, 含轉字串即拋錯者)', async function() {
            let mark = 'zz-secret-9'
            let evil = [undefined, null, '', 12345, [mark], { [mark]: 1 }, Symbol(mark), Object.create(null)]
            let str = (k) => `invalid ${k}: must be a non-empty string`
            let base = { name, symbol, interval, fdOhlc: 'x', fdParam: 'x', timeStart: d.timeStart, timeEnd: d.timeEnd, mode: 'long', keys: [K1], comps: '1,0,0', fdData: path.resolve(fdTmp, 'none') }
            let fns = {
                estimKeys: (p) => estimKeys(ott, p.name, p.symbol, p.interval, p.fdOhlc, p.fdParam, p.timeStart, p.timeEnd, p.mode, p.keys, p.fdData, {}),
                estimPicks: (p) => estimPicks(ott, p.name, p.symbol, p.interval, p.fdOhlc, p.fdParam, p.timeStart, p.timeEnd, p.mode, () => [K1], p.fdData, {}),
                estimComps: (p) => estimComps(ott, p.name, p.symbol, p.interval, p.fdOhlc, p.fdParam, p.timeStart, p.timeEnd, p.mode, p.comps, p.fdData, {}),
                estimFinder: (p) => estimFinder(ott, p.name, p.symbol, p.interval, p.fdOhlc, p.fdParam, p.fdData, {}),
            }
            let args = {
                estimKeys: ['name', 'symbol', 'interval', 'fdOhlc', 'fdParam', 'timeStart', 'timeEnd', 'mode', 'keys', 'fdData'],
                estimPicks: ['name', 'symbol', 'interval', 'fdOhlc', 'fdParam', 'timeStart', 'timeEnd', 'mode', 'fdData'],
                estimComps: ['name', 'symbol', 'interval', 'fdOhlc', 'fdParam', 'timeStart', 'timeEnd', 'mode', 'comps', 'fdData'],
                estimFinder: ['name', 'symbol', 'interval', 'fdOhlc', 'fdParam', 'fdData'],
            }
            let want = { mode: `invalid mode: must be 'long' or 'short'`, keys: 'invalid keys: must be a non-empty array', comps: `invalid comps: must be a string 'a,b,c' of three counts` }
            let n = 0
            for (let [fn, ks] of Object.entries(args)) {
                for (let k of ks) {
                    for (let v of evil) {
                        if (k === 'keys' && Array.isArray(v)) {
                            continue //非空陣列為有效之keys
                        }
                        await assert.rejects(fns[fn]({ ...base, [k]: v }), (e) => {
                            assert.equal(e.message, want[k] ?? str(k), `${fn} ${k}`)
                            return true
                        })
                        n++
                    }
                }
            }
            assert.equal(n, 35 * evil.length - 1)
            for (let v of ['1,2', '1,2,3,4', mark]) {
                await assert.rejects(fns.estimComps({ ...base, comps: v }), { message: want.comps })
            }
            assert.equal(fs.existsSync(base.fdData), false)
        })

        it('estimKeys之任一key含tid之分隔字串(或結尾與其後之分隔字串相連)者以固定訊息拒絕, 不建fdData(WS-KN-03)', async function() {
            let fdData = path.resolve(fdTmp, 'sep-none')
            let core = capped(async () => smOf('20.00%'))
            for (let ks of [[`a${cont.dlmSeps}b`], [K1, `a${cont.dlmSeps}b`], [`a${cont.dlmSeps}`], [cont.dlmSeps], ['a ║', K1], [K1, 'a ║']]) {
                await assert.rejects(solve(fdData, { funRunStrategyCustom: core }, ks), { message: `invalid keys: must not contain the separator ' ║ '` }, JSON.stringify(ks))
            }
            //先於選項之檢測與fdData之檢測
            await assert.rejects(solve('', { uIni: -1 }, ['a ║ b']), { message: `invalid keys: must not contain the separator ' ║ '` })
            assert.equal(fs.existsSync(fdData), false)
        })

        it('分隔字串於剔除與縮寫之後才出現(切段數不符, 或切段數相符而切錯位置)者同樣拒絕, 不建fdData(WS-KN-03)', async function() {
            let fdData = path.resolve(fdTmp, 'sep-abbr')
            let core = capped(async () => smOf('20.00%'))
            let bads = [
                ['a btc_║ b'], //剔除`${name}_`後為'a ║ b'
                ['a 4hr_║ b'], //剔除`${interval}_`後同上
                ['a ║btc_ b'],
                ['a btc_4hr_║4hr_ b'],
                [K1, 'a btc_║ b'],
                ['a btc_║ b', K1],
                ['a btc_║ b', 'c btc_║ d'],
                ['a ║btc_', K1], //剔除後為'a ║', 與其後之分隔字串相連: 切成3段而第2段為'a'、第3段為'║ …', 段數相符而切錯位置
            ]
            for (let ks of bads) {
                let tag = JSON.stringify(ks)
                assert.ok(ks.every((k) => `${k}${cont.dlmSeps}`.indexOf(cont.dlmSeps) === k.length), `${tag} 前提: 各key本身不含分隔字串`)
                await assert.rejects(solve(fdData, { funRunStrategyCustom: core }, ks), { message: `invalid keys: must not contain the separator ' ║ '` }, tag)
            }
            assert.equal(fs.existsSync(fdData), false)
        })

        it('對照: 剔除與縮寫後可由tid還原者照常求解, readStrategies之ps為各key之縮寫(WS-KN-03)', async function() {
            for (let [i, [ks, ps]] of [
                [[K1, 'btc_price_ohlc_Close_param_4hr_rsi'], ['ma_1day', 'p_ohlc_c_param_rsi']],
                [['btc_║ c', 'd btc_'], ['║ c', 'd ']],
                [['a ║btc_'], ['a ║']], //末段之後無分隔字串, 可還原
                [['btc_', K1], ['', 'ma_1day']],
            ].entries()) {
                let fdData = path.resolve(fdTmp, `sep-ok-${i}`)
                await solve(fdData, { funRunStrategyCustom: async () => smOf('20.00%') }, ks)
                let ss = readStrategies(fdData)
                assert.equal(ss.length, 1, JSON.stringify(ks))
                assert.deepEqual(ss[0].ps, ps)
            }
        })

        it('對照: 只含分隔字元而不成分隔字串之key照常求解, 且可由readStrategies還原(WS-KN-03)', async function() {
            let fdData = path.resolve(fdTmp, 'sep-near')
            let ks = ['a║b', '║ c', ' d ']
            await solve(fdData, { funRunStrategyCustom: async () => smOf('20.00%') }, ks)
            let ss = readStrategies(fdData)
            assert.equal(ss.length, 1)
            assert.deepEqual(ss[0].ps, ks)
        })

        it('calcLevelNumTrade之numTrade無效時之訊息為固定文字', function() {
            for (let v of [undefined, null, 'zz-secret-9', {}, Symbol('zz-secret-9')]) {
                assert.throws(() => calcLevelNumTrade(v), { message: 'invalid numTrade: must be a number' })
            }
        })

        it('雜湊碰撞之訊息為固定文字(不含檔名、tkid、name、interval與keys), 既有檔不變', async function() {
            let fdData = path.resolve(fdTmp, 'coll')
            await solve(fdData, { funRunStrategyCustom: async () => smOf('20.00%') })
            let fp = fpOf(fdData)
            let text = fs.readFileSync(fp, 'utf8')
            await assert.rejects(solve(fdData, { funRunStrategyCustom: async () => smOf('99.00%') }, [K2]), { message: 'hash collision: the existing strategy file has different keys' })
            assert.equal(fs.readFileSync(fp, 'utf8'), text)
            for (let patch of [{ tkid: 'zz' }, { name: 'zz' }, { interval: 'zz' }]) {
                putOther(fp, text, '20.00%', patch)
                let before = fs.readFileSync(fp, 'utf8')
                await assert.rejects(solve(fdData, { funRunStrategyCustom: async () => smOf('99.00%') }), { message: 'hash collision: the existing strategy file has a different tkid, name or interval' })
                assert.equal(fs.readFileSync(fp, 'utf8'), before)
            }
        })

    })

    describe('WS-FW-09 寫入前重讀同名檔並重做優劣比較', function() {

        //text, 一個有效之策略檔內容(供模擬他寫入者)
        let text = null
        before(async function() {
            let fdData = path.resolve(fdTmp, 'seed')
            await solve(fdData, { funRunStrategyCustom: async () => smOf('20.00%') })
            text = fs.readFileSync(fpOf(fdData), 'utf8')
        })

        //runRace, 評估核心與重跑皆為50%; 首次存檔前重跑期間由他寫入者寫入同名檔
        let runRace = async (tag, onReplay, extra = {}) => {
            let fdData = path.resolve(fdTmp, tag)
            let fp = fpOf(fdData)
            let n = 0
            let r = solve(fdData, {
                funRunStrategyCustom: async () => smOf('50.00%'),
                useRunStrategyBeforeSave: true,
                funRunStrategyCustomBeforeSave: async () => {
                    n++
                    if (n === 1) {
                        onReplay(fp)
                    }
                    return smOf('50.00%')
                },
                ...extra,
            })
            await r
            return { fp, n }
        }

        it('重跑期間他寫入者寫入較佳者: 不覆寫(原先無同名檔與原有較差之同名檔兩種)', async function() {
            let a = await runRace('race-new', (fp) => putOther(fp, text, '90.00%'))
            assert.ok(a.n >= 1, '前提: 有存檔前重跑')
            assert.equal(rEqIn(a.fp), '90.00%')
            let fdOld = path.resolve(fdTmp, 'race-old')
            fs.mkdirSync(fdOld, { recursive: true })
            putOther(fpOf(fdOld), text, '10.00%')
            let b = await runRace('race-old', (fp) => putOther(fp, text, '90.00%'))
            assert.ok(b.n >= 1, '前提: 有存檔前重跑')
            assert.equal(rEqIn(b.fp), '90.00%')
        })

        it('對照: 重跑期間他寫入者寫入較差者照常覆寫; 其間寫入讀不出內容者拒絕而不覆寫', async function() {
            let a = await runRace('race-worse', (fp) => putOther(fp, text, '10.00%'))
            assert.equal(rEqIn(a.fp), '50.00%')
            let fpBad = null
            await assert.rejects(runRace('race-bad', (fp) => {
                fpBad = fp
                fs.writeFileSync(fp, '{"a":', 'utf8')
            }), { message: 'invalid fdData: must allow reading existing strategy files' })
            assert.equal(fs.readFileSync(fpBad, 'utf8'), '{"a":')
        })

        it('他寫入者之檔含基礎單位(本次未給opt.unit, 須先載入解讀函數)者: 口徑不同, 依既有規則以本次口徑覆寫; 其後同名檔照常比較', async function() {
            let unit = { rule: { stepSize: 0.001, minQty: 0.001, minNotional: 5 }, buffer: 0.1, units: 1 }
            let o = JSON.parse(text)
            let a = await runRace('race-unit', (fp) => putOther(fp, text, '90.00%', { settings: { ...o.settings, unit } }))
            assert.equal(rEqIn(a.fp), '50.00%')
            assert.equal(JSON.parse(fs.readFileSync(a.fp, 'utf8')).settings.unit, undefined)
        })

        it('同時執行之兩次求解(同一行程, 無存檔前重跑): 不論先後皆留下較佳者', async function() {
            for (let [i, [ra, rb]] of [['30.00%', '70.00%'], ['70.00%', '30.00%']].entries()) {
                let fdData = path.resolve(fdTmp, `race-two-${i}`)
                await Promise.all([ra, rb].map((r) => solve(fdData, { funRunStrategyCustom: async () => smOf(r) })))
                assert.equal(rEqIn(fpOf(fdData)), '70.00%')
            }
        })

    })

})
