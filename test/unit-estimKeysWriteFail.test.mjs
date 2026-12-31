import assert from 'assert'
import fs from 'fs'
import path from 'path'
import estimKeys from '../src/estimKeys.mjs'
import estimPicks from '../src/estimPicks.mjs'
import estimComps from '../src/estimComps.mjs'
import estimFinder from '../src/estimFinder.mjs'
import readStrategies from '../src/readStrategies.mjs'
import ott from 'w-trade-backtest/src/ott.mjs'
import { buildFdData, name, symbol, interval } from './unit-setup.mjs'
import { optQuick, stub, capped, isUnder, withFs, sysErr, rejectsFixed, listAll } from './tools/strategyFs.mjs'


//規格來源: sgud/rule/rulebook.md 之 WS-FW-01 ~ WS-FW-05 與 src/estimKeys.mjs、src/readStrategies.mjs 之 JSDoc
//  WS-FW-01 fdData含NUL字元: 各進入點(estimKeys、estimPicks、estimComps、estimFinder)於入口throw `invalid fdData: must not contain a NUL character`, 先於讀取選項、呼叫回呼、載入數據; 非字串或空字串者為`invalid fdData: must be a non-empty string`(WS-FW-08)
//  WS-FW-02 fdData無法建立(或既有者不是資料夾)即reject `invalid fdData: must allow creating the folder`(系統錯誤碼在code), 先於載入數據; 他行程同時建立(回報失敗而夾已存在)不算失敗(指向資料夾之連結見WS-FW-07, unit-estimKeysRefuse)
//  WS-FW-03 寫策略檔失敗(含序列化失敗)即reject `invalid fdData: must allow writing strategy files`(code同上), 既有檔不變、不留暫存檔、其後不再寫; 改名遇占用類錯誤重試至多10次; 經estimPicks、estimComps、estimFinder與五種演算法一致
//  WS-FW-04 策略檔以暫存檔改名寫出, 不就地寫目標; 內容為格式化2空白之json
//  WS-FW-05 readStrategies略過寫策略檔時之暫存檔(寫入中或殘留), 其他檔之行為不變


let fdTmp = path.resolve('./test/_tmp/estimKeysWriteFail')

let MSG_NUL = 'invalid fdData: must not contain a NUL character'
let MSG_CREATE = 'invalid fdData: must allow creating the folder'
let MSG_READ = 'invalid fdData: must allow reading existing strategy files'
let MSG_WRITE = 'invalid fdData: must allow writing strategy files'

//CODES_KIND, 該路徑已有檔案或懸空連結而建不出資料夾時之錯誤碼, 由wsemi之建夾決定: 1.9.125不帶, 其後版本為ENOTDIR(種類不合)
let CODES_KIND = [undefined, 'ENOTDIR']

let K = 'ma_1day'
let d = null

//solve, 以替身核心求解
let solve = (fdData, extra = {}, dd = d) => estimKeys(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', [K], fdData, { ...optQuick, funRunStrategyCustom: stub(), ...extra })

//dNone, 不存在之數據資料夾: 錯誤須先於載入數據
let dNone = () => ({ ...d, fdOhlc: path.resolve(fdTmp, 'no-ohlc'), fdParam: path.resolve(fdTmp, 'no-param') })

//seed, 先成功寫出一個策略(rEq 20%), 回傳{fp, bytes}
let seed = async (fdData) => {
    await solve(fdData)
    let ns = listAll(fdData)
    assert.strictEqual(ns.length, 1, '前提: 種子為單一策略檔')
    let fp = path.resolve(fdData, ns[0])
    return { fp, name: ns[0], bytes: fs.readFileSync(fp) }
}


describe('estimKeys之策略資料夾建立與策略檔寫入失敗', function() {

    this.timeout(30000)

    before(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        d = buildFdData(fdTmp, 'data', [K], { n: 30 })
    })

    after(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
    })

    describe('WS-FW-01 fdData含NUL字元', function() {

        let fdNul = () => `${path.resolve(fdTmp, 'nul')}\0x`

        it('estimKeys於入口throw固定訊息(先於載入數據: 數據資料夾不存在亦先得此錯誤), 非字串者另為固定訊息', async function() {
            let dd = dNone()
            await rejectsFixed(solve(fdNul(), {}, dd), MSG_NUL, undefined, 'estimKeys')
            await assert.rejects(solve(123, {}, dd), (err) => err.message === 'invalid fdData: must be a non-empty string')
            assert.ok(!fs.existsSync(path.resolve(fdTmp, 'nul')))
        })

        it('estimPicks於呼叫回呼之前throw', async function() {
            let called = []
            let funPickKeys = () => {
                called.push('pick')
                return [K]
            }
            let opt = {
                ...optQuick,
                funRunStrategyCustom: stub(),
                funFilterKeysNorm: async (ks) => {
                    called.push('filter')
                    return ks
                },
            }
            await rejectsFixed(estimPicks(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', funPickKeys, fdNul(), opt), MSG_NUL, undefined, 'estimPicks')
            assert.deepStrictEqual(called, [])
        })

        it('estimComps於comps段數檢查之前throw', async function() {
            await rejectsFixed(estimComps(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', '1,0', fdNul(), { ...optQuick }), MSG_NUL, undefined, 'estimComps')
        })

        it('estimFinder於讀取任何選項之前throw', async function() {
            let read = []
            let opt = {}
            for (let k of ['mode', 'timeStart', 'timeEnd', 'comps']) {
                Object.defineProperty(opt, k, {
                    enumerable: true,
                    get: () => {
                        read.push(k)
                        return undefined
                    },
                })
            }
            await rejectsFixed(estimFinder(ott, name, symbol, interval, d.fdOhlc, d.fdParam, fdNul(), opt), MSG_NUL, undefined, 'estimFinder')
            assert.deepStrictEqual(read, [])
        })

    })

    describe('WS-FW-02 建立fdData失敗', function() {

        it('fdData為既有檔案: reject固定訊息(無code或ENOTDIR), 該檔不變, 先於載入數據', async function() {
            let fp = path.resolve(fdTmp, 'is-file')
            fs.writeFileSync(fp, 'keep-me', 'utf8')
            await rejectsFixed(solve(fp, {}, dNone()), MSG_CREATE, CODES_KIND, 'file')
            assert.strictEqual(fs.readFileSync(fp, 'utf8'), 'keep-me')
        })

        it('fdData之上層為檔案: reject固定訊息並帶系統錯誤碼', async function() {
            let fp = path.resolve(fdTmp, 'parent-file')
            fs.writeFileSync(fp, 'p', 'utf8')
            await rejectsFixed(solve(path.resolve(fp, 'sub'), {}, dNone()), MSG_CREATE, ['ENOTDIR', 'ENOENT', 'EEXIST'], 'under-file')
            assert.strictEqual(fs.readFileSync(fp, 'utf8'), 'p')
        })

        it('mkdir失敗(EACCES): reject固定訊息與code, 訊息不帶路徑', async function() {
            let fdData = path.resolve(fdTmp, 'deny', 'st')
            await withFs({
                mkdirSync: (orig) => (p, o) => {
                    if (isUnder(p, fdData)) {
                        throw sysErr('EACCES', p)
                    }
                    return orig(p, o)
                },
            }, () => rejectsFixed(solve(fdData, {}, dNone()), MSG_CREATE, 'EACCES', 'eacces'))
            assert.ok(!fs.existsSync(fdData))
        })

        it('指向已不存在資料夾之連結: reject固定訊息', async function() {
            let fdReal = path.resolve(fdTmp, 'gone-target')
            let fdLink = path.resolve(fdTmp, 'gone-link')
            fs.mkdirSync(fdReal)
            fs.symlinkSync(fdReal, fdLink, 'junction')
            fs.rmdirSync(fdReal)
            try {
                await rejectsFixed(solve(fdLink, {}, dNone()), MSG_CREATE, [...CODES_KIND, 'ENOENT', 'EEXIST'], 'dangling')
                assert.ok(!fs.existsSync(fdReal))
            }
            finally {
                fs.unlinkSync(fdLink)
            }
        })

        it('建夾回報失敗但夾已存在(他行程同時建立): 照常寫入', async function() {
            let fdData = path.resolve(fdTmp, 'race')
            let n = 0
            await withFs({
                mkdirSync: (orig) => (p, o) => {
                    let r = orig(p, o)
                    if (isUnder(p, fdData) && n === 0) {
                        n++
                        throw sysErr('EEXIST', p)
                    }
                    return r
                },
            }, () => solve(fdData))
            assert.strictEqual(n, 1, '前提: 建夾之錯誤確實發生')
            assert.strictEqual(listAll(fdData).length, 1)
        })

        it('多層不存在之路徑照常建立', async function() {
            let fdData = path.resolve(fdTmp, 'deep', 'a', 'b')
            await solve(fdData)
            assert.strictEqual(listAll(fdData).length, 1)
        })

    })

    describe('WS-FW-03 寫策略檔失敗', function() {

        it('寫到一半失敗(ENOSPC): reject固定訊息與code, 既有策略檔逐位元組不變、不留暫存檔、只嘗試寫一次', async function() {
            let fdData = path.resolve(fdTmp, 'partial')
            let s = await seed(fdData)
            let nWrite = 0
            await withFs({
                writeFileSync: (orig) => (p, c, o) => {
                    if (isUnder(p, fdData)) {
                        nWrite++
                        orig(p, String(c).slice(0, 40), o) //只寫出前40字後失敗
                        throw sysErr('ENOSPC', p)
                    }
                    return orig(p, c, o)
                },
            }, () => rejectsFixed(solve(fdData, { funRunStrategyCustom: stub('90.00%') }), MSG_WRITE, 'ENOSPC', 'partial'))
            assert.strictEqual(nWrite, 1)
            assert.deepStrictEqual(listAll(fdData), [s.name])
            assert.ok(fs.readFileSync(s.fp).equals(s.bytes), '既有檔須逐位元組不變')
        })

        it('改名持續遇占用(EPERM): 重試10次後reject, 既有策略檔不變、不留暫存檔', async function() {
            let fdData = path.resolve(fdTmp, 'busy')
            let s = await seed(fdData)
            let nRename = 0
            await withFs({
                renameSync: (orig) => (a, b) => {
                    if (isUnder(b, fdData)) {
                        nRename++
                        throw sysErr('EPERM', b)
                    }
                    return orig(a, b)
                },
            }, () => rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(stub('90.00%')) }), MSG_WRITE, 'EPERM', 'busy'))
            assert.strictEqual(nRename, 11) //首次加重試10次
            assert.deepStrictEqual(listAll(fdData), [s.name])
            assert.ok(fs.readFileSync(s.fp).equals(s.bytes))
        })

        it('改名暫時占用(前5次EPERM)後成功: resolve且寫入新內容', async function() {
            let fdData = path.resolve(fdTmp, 'busy-then-ok')
            let s = await seed(fdData)
            let nRename = 0
            await withFs({
                renameSync: (orig) => (a, b) => {
                    if (isUnder(b, fdData) && nRename < 5) {
                        nRename++
                        throw sysErr('EPERM', b)
                    }
                    return orig(a, b)
                },
            }, () => solve(fdData, { funRunStrategyCustom: stub('90.00%') }))
            assert.strictEqual(nRename, 5)
            assert.deepStrictEqual(listAll(fdData), [s.name])
            assert.strictEqual(JSON.parse(fs.readFileSync(s.fp, 'utf8')).summary.rEquivalentCumuProfitOrLossFinalNormYear, '90.00%')
        })

        it('策略檔之位置已是資料夾(存在而讀不出, WS-FW-06): reject讀取訊息與EISDIR, 不留暫存檔, 該資料夾不變', async function() {
            let fdData = path.resolve(fdTmp, 'as-dir')
            let s = await seed(fdData)
            fs.unlinkSync(s.fp)
            fs.mkdirSync(s.fp)
            await rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(stub()) }), MSG_READ, 'EISDIR', 'as-dir')
            assert.deepStrictEqual(listAll(fdData), [s.name])
            assert.deepStrictEqual(listAll(s.fp), [])
        })

        it('摘要無法序列化(BigInt、循環參照): reject固定訊息(無code), 既有策略檔不變', async function() {
            let fdData = path.resolve(fdTmp, 'serialize')
            let s = await seed(fdData)
            let circ = {}
            circ.self = circ
            for (let [tag, extra] of [['bigint', { x: 1n }], ['circular', { x: circ }]]) {
                await rejectsFixed(solve(fdData, { funRunStrategyCustom: stub('90.00%', extra) }), MSG_WRITE, undefined, tag)
                assert.deepStrictEqual(listAll(fdData), [s.name], tag)
                assert.ok(fs.readFileSync(s.fp).equals(s.bytes), tag)
            }
        })

        it('第3次寫檔失敗: reject, 先前寫出之策略檔皆完整, 其後不再寫、不留暫存檔', async function() {
            let fdData = path.resolve(fdTmp, 'third')
            let k = 0
            let core = async () => {
                k++
                return { summary: { numTrade: [3, 30, 300, 3000, 7][Math.min(k - 1, 4)], rWin: '60.00%', uEquityFinal: 1200, rEquivalentCumuProfitOrLossFinalNormYear: '20.00%' } }
            }
            let nWrite = 0
            await withFs({
                writeFileSync: (orig) => (p, c, o) => {
                    if (isUnder(p, fdData)) {
                        nWrite++
                        if (nWrite === 3) {
                            throw sysErr('EIO', p)
                        }
                    }
                    return orig(p, c, o)
                },
            }, () => rejectsFixed(solve(fdData, { funRunStrategyCustom: core }), MSG_WRITE, 'EIO', 'third'))
            assert.strictEqual(nWrite, 3)
            assert.strictEqual(k, 3) //失敗後不再評估
            let ns = listAll(fdData)
            assert.strictEqual(ns.length, 2)
            for (let n of ns) {
                assert.ok(n.endsWith('.json'), n)
                assert.strictEqual(JSON.parse(fs.readFileSync(path.resolve(fdData, n), 'utf8')).name, name)
            }
        })

        it('覆寫之日誌(較差者、基礎單位口徑不同、時間口徑不同)於寫入成功後才印: 寫入失敗者一行皆不印, 成功者於改名之後恰印一行', async function() {
            let unit = { rule: { stepSize: 0.001, minQty: 0.001, minNotional: 5 } }
            let cases = [
                ['worse', {}, '覆寫較差策略...'],
                ['unit', { unit }, '警告: 既有策略與本次之基礎單位口徑不同, 以本次口徑覆寫(不比較等效年化)'],
                ['time', { intervalSec: 14400, timeBasis: 'span' }, '警告: 既有策略與本次之時間口徑不同, 以本次口徑覆寫(不比較等效年化)'],
            ]
            for (let [tag, extra, msg] of cases) {
                let fdData = path.resolve(fdTmp, `log-${tag}`)
                let s = await seed(fdData)
                let events = []
                //run, 開日誌求解, 依序記錄改名(寫入完成)與覆寫之日誌
                let run = async (fail) => {
                    events = []
                    let logOrig = console.log
                    console.log = (...args) => {
                        let t = String(args[0])
                        if (t.startsWith('覆寫') || t.startsWith('警告')) {
                            events.push(t)
                        }
                    }
                    try {
                        return await withFs({
                            writeFileSync: (orig) => (p, c, o) => {
                                if (fail && isUnder(p, fdData)) {
                                    throw sysErr('ENOSPC', p)
                                }
                                return orig(p, c, o)
                            },
                            renameSync: (orig) => (a, b) => {
                                let r = orig(a, b)
                                if (isUnder(b, fdData)) {
                                    events.push('renamed')
                                }
                                return r
                            },
                        }, () => solve(fdData, { ...extra, funRunStrategyCustom: stub('90.00%'), useShowLog: true }))
                    }
                    finally {
                        console.log = logOrig
                    }
                }
                await rejectsFixed(run(true), MSG_WRITE, 'ENOSPC', tag)
                assert.deepStrictEqual(events, [], `${tag} 寫入失敗`)
                assert.ok(fs.readFileSync(s.fp).equals(s.bytes), `${tag} 既有檔不變`)
                await run(false)
                assert.deepStrictEqual(events, ['renamed', msg], `${tag} 寫入成功`)
            }
        })

        it('覆寫之日誌只於開日誌而確有覆寫時印: 寫出新檔者無此日誌(亦不印空白列), 未開日誌者覆寫時不印', async function() {
            let unit = { rule: { stepSize: 0.001, minQty: 0.001, minNotional: 5 } }
            //run, 求解並收集全部日誌之引數
            let run = async (fdData, extra) => {
                let calls = []
                let logOrig = console.log
                console.log = (...args) => {
                    calls.push(args)
                }
                try {
                    await solve(fdData, extra)
                }
                finally {
                    console.log = logOrig
                }
                return calls
            }
            let isOver = (args) => /^(覆寫|警告)/.test(String(args[0]))

            //新檔: 有其他日誌('可用參數組')而無零引數之呼叫、無覆寫之日誌
            let fdNew = path.resolve(fdTmp, 'log-new')
            let calls = await run(fdNew, { useShowLog: true })
            assert.strictEqual(listAll(fdNew).length, 1)
            assert.ok(calls.some((args) => args[1] === '可用參數組'))
            assert.strictEqual(calls.filter((args) => args.length === 0).length, 0)
            assert.strictEqual(calls.filter(isOver).length, 0)

            //未開日誌: 檔案確有覆寫而無覆寫之日誌
            for (let [tag, extra] of [['worse', {}], ['unit', { unit }], ['time', { intervalSec: 14400, timeBasis: 'span' }]]) {
                for (let off of [{}, { useShowLog: false }]) {
                    let fdData = path.resolve(fdTmp, `log-off-${tag}-${Object.keys(off).length}`)
                    let s = await seed(fdData)
                    let cs = await run(fdData, { ...extra, ...off, funRunStrategyCustom: stub('90.00%') })
                    assert.ok(!fs.readFileSync(s.fp).equals(s.bytes), `${tag} 前提: 已覆寫`)
                    assert.strictEqual(cs.filter(isOver).length, 0, tag)
                }
            }
        })

        it('存檔前重跑(useRunStrategyBeforeSave)後之寫檔失敗同樣reject', async function() {
            let fdData = path.resolve(fdTmp, 'rerun')
            await withFs({
                writeFileSync: (orig) => (p, c, o) => {
                    if (isUnder(p, fdData)) {
                        throw sysErr('ENOSPC', p)
                    }
                    return orig(p, c, o)
                },
            }, () => rejectsFixed(solve(fdData, { useRunStrategyBeforeSave: true, funRunStrategyCustomBeforeSave: stub('30.00%') }), MSG_WRITE, 'ENOSPC', 'rerun'))
            assert.deepStrictEqual(listAll(fdData), [])
        })

        it('五種演算法皆reject(最佳化函數不吞錯)', async function() {
            for (let methodOml of ['RGA', 'DE', 'HS', 'PSO', 'ACO']) {
                let fdData = path.resolve(fdTmp, `oml-${methodOml}`)
                await withFs({
                    writeFileSync: (orig) => (p, c, o) => {
                        if (isUnder(p, fdData)) {
                            throw sysErr('EACCES', p)
                        }
                        return orig(p, c, o)
                    },
                }, () => rejectsFixed(solve(fdData, { methodOml }), MSG_WRITE, 'EACCES', methodOml))
                assert.deepStrictEqual(listAll(fdData), [], methodOml)
            }
        })

        it('經estimPicks、estimComps、estimFinder: 建夾與寫檔之失敗皆原樣reject', async function() {
            let opt = { ...optQuick, funRunStrategyCustom: stub(), mode: 'long', comps: '1,0,0', timeStart: d.timeStart, timeEnd: d.timeEnd }
            let calls = {
                picks: (fdData) => estimPicks(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', () => [K], fdData, opt),
                comps: (fdData) => estimComps(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', '1,0,0', fdData, opt),
                finder: (fdData) => estimFinder(ott, name, symbol, interval, d.fdOhlc, d.fdParam, fdData, opt),
            }
            for (let [tag, call] of Object.entries(calls)) {
                let fdOk = path.resolve(fdTmp, `entry-ok-${tag}`)
                await call(fdOk)
                assert.strictEqual(listAll(fdOk).length, 1, `${tag} 前提: 正常時寫出策略`)
                let fpFile = path.resolve(fdTmp, `entry-file-${tag}`)
                fs.writeFileSync(fpFile, 'f', 'utf8')
                await rejectsFixed(call(fpFile), MSG_CREATE, CODES_KIND, tag)
                let fdData = path.resolve(fdTmp, `entry-write-${tag}`)
                await withFs({
                    writeFileSync: (orig) => (p, c, o) => {
                        if (isUnder(p, fdData)) {
                            throw sysErr('EPERM', p)
                        }
                        return orig(p, c, o)
                    },
                }, () => rejectsFixed(call(fdData), MSG_WRITE, 'EPERM', tag))
                assert.deepStrictEqual(listAll(fdData), [], tag)
            }
        })

    })

    describe('WS-FW-04、WS-FW-05 暫存檔改名寫出與讀取端', function() {

        it('不就地寫目標: 只寫同資料夾之暫存檔再改名取代; 內容為格式化2空白之json; 寫入中readStrategies不含暫存檔', async function() {
            let fdData = path.resolve(fdTmp, 'atomic')
            let writes = []
            let renames = []
            let seen = []
            let patches = {
                writeFileSync: (orig) => (p, c, o) => {
                    if (isUnder(p, fdData)) {
                        writes.push(path.basename(String(p)))
                    }
                    return orig(p, c, o)
                },
                renameSync: (orig) => (a, b) => {
                    if (isUnder(b, fdData)) {
                        renames.push({ from: String(a), to: String(b) })
                        //改名前之瞬間: 暫存檔已存在, 讀取端不得列出它
                        seen.push({
                            all: listAll(fdData),
                            ss: readStrategies(fdData, { readContent: true }).map((s) => s.name),
                        })
                    }
                    return orig(a, b)
                },
            }
            await withFs(patches, () => solve(fdData)) //新檔
            await withFs(patches, () => solve(fdData, { funRunStrategyCustom: stub('90.00%') })) //覆寫
            let ns = listAll(fdData)
            assert.strictEqual(ns.length, 1)
            let fn = ns[0]
            let fp = path.resolve(fdData, fn)
            assert.strictEqual(renames.length, 2)
            assert.strictEqual(writes.length, 2)
            for (let i = 0; i < 2; i++) {
                assert.strictEqual(path.resolve(renames[i].to), fp)
                assert.strictEqual(path.dirname(path.resolve(renames[i].from)), fdData)
                assert.strictEqual(path.basename(renames[i].from), writes[i])
                assert.ok(writes[i] !== fn && writes[i].startsWith(`${fn}.`) && writes[i].endsWith('.tmp'), writes[i])
                assert.ok(seen[i].all.includes(writes[i]), '前提: 改名前暫存檔存在')
            }
            assert.deepStrictEqual(seen[0].ss, []) //新檔: 尚無策略
            assert.deepStrictEqual(seen[1].ss, [fn]) //覆寫: 只有舊之正式檔
            let s = fs.readFileSync(fp, 'utf8')
            assert.strictEqual(s, JSON.stringify(JSON.parse(s), null, 2))
        })

        it('殘留之暫存檔(完整或不完整)各解析來源皆不列出; 名稱不符暫存檔樣式之檔照舊列出', async function() {
            let fdData = path.resolve(fdTmp, 'leftover')
            let s = await seed(fdData)
            let full = s.bytes.toString('utf8')
            let tmps = [
                `${s.name}.1234-m1abc2de-x9z0.tmp`,
                `${s.name}.9-0-.tmp`, //隨機碼可短於4碼
                'short_6_0123456789abcdef.json.77-lq2-a1.tmp',
            ]
            fs.writeFileSync(path.resolve(fdData, tmps[0]), full, 'utf8')
            fs.writeFileSync(path.resolve(fdData, tmps[1]), full.slice(0, 50), 'utf8')
            fs.writeFileSync(path.resolve(fdData, tmps[2]), full, 'utf8')
            for (let fromContent of ['auto', 'content', 'filename']) {
                for (let readContent of [false, true]) {
                    let names = readStrategies(fdData, { fromContent, readContent }).map((v) => v.name)
                    assert.deepStrictEqual(names, [s.name], `${fromContent} ${readContent}`)
                }
            }
            //不符樣式者不受影響(照舊由檔名反解列出)
            let others = [
                'notes.tmp',
                `${s.name}.tmp`,
                `x${s.name}.1-a-b.tmp`,
                `${s.name}.1-a-b.tmp.json`,
                'long_6_0123456789abcde.json.1-a-b.tmp', //雜湊少一碼
                `${s.name}.a-b-c.tmp`, //行程編號段非數字
            ]
            for (let f of others) {
                fs.writeFileSync(path.resolve(fdData, f), 'z', 'utf8')
            }
            let names = readStrategies(fdData, { fromContent: 'filename' }).map((v) => v.name).sort()
            assert.deepStrictEqual(names, [s.name, ...others].sort())
        })

        it('資料夾內只有暫存檔時回傳空陣列', function() {
            let fdData = path.resolve(fdTmp, 'only-tmp')
            fs.mkdirSync(fdData)
            fs.writeFileSync(path.resolve(fdData, 'long_3_0123456789abcdef.json.1-a-b.tmp'), '{"tid":"x"}', 'utf8')
            assert.deepStrictEqual(readStrategies(fdData), [])
        })

    })

})
