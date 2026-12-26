import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { execFileSync, spawnSync } from 'child_process'
import nodeModule from 'module'
import estimKeys from '../src/estimKeys.mjs'
import estimPicks from '../src/estimPicks.mjs'
import estimComps from '../src/estimComps.mjs'
import estimFinder from '../src/estimFinder.mjs'
import readStrategies from '../src/readStrategies.mjs'
import { chkNotLinkFolder } from '../src/_fsData.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import ott from 'w-trade-backtest/src/ott.mjs'
import { buildFdData, name, symbol, interval } from './unit-setup.mjs'
import { optQuick, stub, capped, isUnder, withFs, sysErr, failAt, rejectsFixed, listAll, holdFile } from './tools/strategyFs.mjs'


//規格來源: sgud/rule/rulebook.md 之 WS-FW-06、WS-FW-07 與 src/estimKeys.mjs、src/readStrategies.mjs 之 JSDoc
//  WS-FW-06 舊策略檔存在而讀不出可比較之內容即不覆寫, reject `invalid fdData: must allow reading existing strategy files`: 讀取失敗者code為系統錯誤碼(無碼者'E_READ');
//           非json、非物件、或須比較時summary.rEquivalentCumuProfitOrLossFinalNormYear非百分比字串者code'E_PARSE'; 空字串(無交易)可比較(視為0); 舊檔不存在照常寫入;
//           基礎單位或時間口徑可解讀而不同者不比較績效, 照舊覆寫(WS-BU-08、WS-TB-04); settings非物件、unit有值而無法解析(含解析檔取不到)、timeBasis非'open'或'span'、'span'而intervalSec非正整數者同拒(E_PARSE)
//  WS-FW-07 策略夾本身為指向資料夾之連結(符號連結、junction、掛載點型): 寫入端(四個進入點)reject `invalid fdData: must not be a link to a folder`, readStrategies throw `invalid fd: must not be a link to a folder`,
//           指向處不變; 上層路徑經連結者、指向已不存在資料夾之連結(寫入端依WS-FW-02、讀取端回空陣列)不在此列; 跟隨連結後或本身之狀態讀不到(ENOENT、ENOTDIR、ELOOP、ENAMETOOLONG以外之錯誤)者無從得知是否為連結, 以`failed to read the strategy folder`與系統錯誤碼拒收


let fdTmp = path.resolve('./test/_tmp/estimKeysRefuse')

let MSG_CREATE = 'invalid fdData: must allow creating the folder'
let MSG_READ = 'invalid fdData: must allow reading existing strategy files'
let MSG_WRITE = 'invalid fdData: must allow writing strategy files'
let MSG_LINK_DATA = 'invalid fdData: must not be a link to a folder'
let MSG_LINK_FD = 'invalid fd: must not be a link to a folder'
let MSG_LIST = 'failed to read the strategy folder'

let K = 'ma_1day'
let d = null
let bWin = process.platform === 'win32'

//solve, 以替身核心求解
let solve = (fdData, extra = {}, dd = d) => estimKeys(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', [K], fdData, { ...optQuick, funRunStrategyCustom: stub(), ...extra })

//dNone, 不存在之數據資料夾: 錯誤須先於載入數據
let dNone = () => ({ ...d, fdOhlc: path.resolve(fdTmp, 'no-ohlc'), fdParam: path.resolve(fdTmp, 'no-param') })

//seed, 先成功寫出一個策略(預設20%), 回傳{fp, name, bytes, data}
let seed = async (fdData, rEq = '20.00%') => {
    await solve(fdData, { funRunStrategyCustom: stub(rEq) })
    let ns = listAll(fdData)
    assert.strictEqual(ns.length, 1, '前提: 種子為單一策略檔')
    let fp = path.resolve(fdData, ns[0])
    let bytes = fs.readFileSync(fp)
    return { fp, name: ns[0], bytes, data: JSON.parse(bytes.toString('utf8')) }
}

//rEqIn, 策略檔內之等效年化盈虧
let rEqIn = (fp) => JSON.parse(fs.readFileSync(fp, 'utf8')).summary.rEquivalentCumuProfitOrLossFinalNormYear

//assertKept, 拒寫後策略夾只有原檔且逐位元組不變(不留暫存檔)
let assertKept = (fdData, s, bytes, tag) => {
    assert.deepStrictEqual(listAll(fdData), [s.name], tag)
    assert.ok(fs.readFileSync(s.fp).equals(bytes), `${tag} 舊檔須逐位元組不變`)
}

//rmLink, 拆除連結本身(不動指向處)
let rmLink = (p) => {
    if (fs.lstatSync(p).isSymbolicLink()) {
        fs.unlinkSync(p)
    }
    else {
        fs.rmdirSync(p) //掛載點型目錄連結, lstat回報為資料夾; rmdir只移除連結
    }
}

//mkMountPoint, 建指向磁碟區GUID路徑之目錄連結(掛載點型, 僅Windows, 不需系統管理員); 無法取得磁碟區GUID回傳false
let mkMountPoint = (target, link) => {
    let root = path.parse(target).root
    let guid = ''
    try {
        guid = execFileSync('mountvol', [root, '/L'], { windowsHide: true, encoding: 'utf8' }).trim()
    }
    catch (err) {
        return false
    }
    if (!guid.startsWith('\\\\?\\Volume{')) {
        return false
    }
    fs.symlinkSync(`${guid}${target.slice(root.length)}`, link, 'junction')
    return true
}


describe('estimKeys之舊策略檔讀取失敗與策略夾為連結之拒收', function() {

    this.timeout(30000)

    before(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        d = buildFdData(fdTmp, 'data', [K], { n: 30 })
    })

    after(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
    })

    describe('WS-FW-06 舊策略檔存在而讀不出可比較之內容時拒寫', function() {

        it('內容非json(截斷、空檔、亂碼): 新解較差或較佳皆reject(E_PARSE), 舊檔逐位元組不變', async function() {
            let fdData = path.resolve(fdTmp, 'corrupt')
            let s = await seed(fdData, '90.00%')
            let cases = [['truncated', s.bytes.subarray(0, 60)], ['empty', Buffer.alloc(0)], ['garbage', Buffer.from('not json {', 'utf8')]]
            for (let [tag, content] of cases) {
                fs.writeFileSync(s.fp, content)
                for (let rNew of ['5.00%', '99.00%']) {
                    await rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(stub(rNew)) }), MSG_READ, 'E_PARSE', `${tag} ${rNew}`)
                    assertKept(fdData, s, content, `${tag} ${rNew}`)
                }
            }
        })

        it('內容為json但非物件(null、陣列、數字、字串、布林): reject(E_PARSE), 舊檔不變', async function() {
            let fdData = path.resolve(fdTmp, 'non-object')
            let s = await seed(fdData)
            for (let text of ['null', '[]', '[{"a":1}]', '5', '"x"', 'true']) {
                fs.writeFileSync(s.fp, text, 'utf8')
                await rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(stub('99.00%')) }), MSG_READ, 'E_PARSE', text)
                assertKept(fdData, s, Buffer.from(text, 'utf8'), text)
            }
        })

        it('同口徑須比較而舊等效年化盈虧無法解讀(缺summary或缺欄、非字串、非百分比): reject(E_PARSE), 舊檔不變', async function() {
            let fdData = path.resolve(fdTmp, 'bad-metric')
            let s = await seed(fdData)
            let setRatio = (v) => (o) => {
                o.summary.rEquivalentCumuProfitOrLossFinalNormYear = v
            }
            let muts = [
                ['no-summary', (o) => delete o.summary],
                ['empty-summary', (o) => Object.assign(o, { summary: {} })],
                ['null', setRatio(null)],
                ['number', setRatio(0.5)],
                ['no-percent', setRatio('50')],
                ['percent-only', setRatio('%')],
                ['text', setRatio('abc%')],
                ['double-percent', setRatio('5%%')],
            ]
            for (let [tag, mut] of muts) {
                let o = JSON.parse(s.bytes.toString('utf8'))
                mut(o)
                let content = Buffer.from(JSON.stringify(o), 'utf8')
                fs.writeFileSync(s.fp, content)
                await rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(stub('99.00%')) }), MSG_READ, 'E_PARSE', tag)
                assertKept(fdData, s, content, tag)
            }
        })

        it('可解讀之舊值照舊比較: 空字串(無交易)視為0, 帶空白與指數寫法之百分比', async function() {
            for (let [tag, rOld, rLow, rHigh] of [['empty', '', '-5.00%', '3.00%'], ['spaces', ' 12.00% ', '10.00%', '13.00%'], ['exp', '1e+21%', '99.00%', '2e+21%']]) {
                let fdData = path.resolve(fdTmp, `readable-${tag}`)
                let s = await seed(fdData)
                let o = s.data
                o.summary.rEquivalentCumuProfitOrLossFinalNormYear = rOld
                fs.writeFileSync(s.fp, JSON.stringify(o), 'utf8')
                await solve(fdData, { funRunStrategyCustom: stub(rLow) })
                assert.strictEqual(rEqIn(s.fp), rOld, `${tag} 較差不覆寫`)
                await solve(fdData, { funRunStrategyCustom: stub(rHigh) })
                assert.strictEqual(rEqIn(s.fp), rHigh, `${tag} 較佳覆寫`)
            }
        })

        it('時間口徑或基礎單位口徑不同者不比較績效, 舊值無法解讀亦照舊覆寫(WS-BU-08、WS-TB-04)', async function() {
            let muts = [
                ['time', { timeBasis: 'span', intervalSec: 14400 }],
                ['unit', { unit: { rule: { stepSize: 1, minQty: 1, minNotional: 1 } } }],
            ]
            for (let [tag, settings] of muts) {
                let fdData = path.resolve(fdTmp, `basis-${tag}`)
                let s = await seed(fdData)
                let o = s.data
                Object.assign(o.settings, settings)
                o.summary.rEquivalentCumuProfitOrLossFinalNormYear = 'abc'
                fs.writeFileSync(s.fp, JSON.stringify(o), 'utf8')
                await solve(fdData, { funRunStrategyCustom: stub('5.00%') })
                assert.strictEqual(rEqIn(s.fp), '5.00%', tag)
            }
        })

        it('讀取失敗(EBUSY、EPERM、EACCES、EIO): reject固定訊息與該系統錯誤碼, 較差之新解不覆寫, 訊息不帶路徑', async function() {
            let fdData = path.resolve(fdTmp, 'read-fail')
            let s = await seed(fdData, '90.00%')
            for (let code of ['EBUSY', 'EPERM', 'EACCES', 'EIO']) {
                let n = 0
                await withFs({
                    readFileSync: (orig) => (p, ...a) => {
                        if (isUnder(p, fdData)) {
                            n++
                            throw sysErr(code, p)
                        }
                        return orig(p, ...a)
                    },
                }, () => rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(stub('5.00%')) }), MSG_READ, code, code))
                assert.strictEqual(n, 1, `${code} 前提: 讀取失敗一次即拒`)
                assertKept(fdData, s, s.bytes, code)
            }
        })

        it('讀取失敗而無系統錯誤碼: code為E_READ, 舊檔不變', async function() {
            let fdData = path.resolve(fdTmp, 'read-fail-nocode')
            let s = await seed(fdData, '90.00%')
            await withFs({
                readFileSync: (orig) => (p, ...a) => {
                    if (isUnder(p, fdData)) {
                        throw new Error('boom')
                    }
                    return orig(p, ...a)
                },
            }, () => rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(stub('99.00%')) }), MSG_READ, 'E_READ', 'nocode'))
            assertKept(fdData, s, s.bytes, 'nocode')
        })

        it('舊檔被他行程獨占持有(子行程): reject(EBUSY), 舊檔不變', async function() {
            if (!bWin) {
                this.skip()
            }
            let fdData = path.resolve(fdTmp, 'hold-exclusive')
            let s = await seed(fdData, '20.00%')
            let release = await holdFile(s.fp, 'exclusive')
            try {
                assert.throws(() => fs.readFileSync(s.fp), (err) => err.code === 'EBUSY', '前提: 持有期間不可讀')
                await rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(stub('90.00%')) }), MSG_READ, 'EBUSY', 'exclusive')
            }
            finally {
                await release()
            }
            assertKept(fdData, s, s.bytes, 'exclusive')
        })

        it('舊檔被他行程一般持有(子行程openSync): 較差解不寫, 較佳解因改名被拒而reject(寫入訊息, EPERM), 舊檔不變', async function() {
            if (!bWin) {
                this.skip() //posix上改名取代開啟中之檔會成功
            }
            let fdData = path.resolve(fdTmp, 'hold-shared')
            let s = await seed(fdData, '20.00%')
            let release = await holdFile(s.fp, 'shared')
            try {
                await solve(fdData, { funRunStrategyCustom: stub('5.00%') })
                assertKept(fdData, s, s.bytes, 'shared-low')
                await rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(stub('90.00%')) }), MSG_WRITE, 'EPERM', 'shared-high')
            }
            finally {
                await release()
            }
            assertKept(fdData, s, s.bytes, 'shared-high')
        })

        it('舊檔不存在(策略夾已存在且為空)照常寫入', async function() {
            let fdData = path.resolve(fdTmp, 'absent')
            fs.mkdirSync(fdData)
            await solve(fdData)
            assert.strictEqual(listAll(fdData).length, 1)
        })

        it('存檔前重跑換檔名後之重檢: 重跑檔名之舊檔讀不出即reject, 舊檔不變且不寫其他檔', async function() {
            let fdData = path.resolve(fdTmp, 'rerun')
            let s = await seed(fdData) //交易次數30(級距12)
            let content = Buffer.from('{broken', 'utf8')
            fs.writeFileSync(s.fp, content)
            let core = async () => ({ summary: { numTrade: 3, rWin: '60.00%', uEquityFinal: 1200, rEquivalentCumuProfitOrLossFinalNormYear: '99.00%' } }) //級距1, 其檔不存在, 通過第一次檢查
            await rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(core), useRunStrategyBeforeSave: true, funRunStrategyCustomBeforeSave: stub('99.00%') }), MSG_READ, 'E_PARSE', 'rerun')
            assertKept(fdData, s, content, 'rerun')
        })

    })

    describe('WS-FW-06 舊檔之口徑(settings)無法解讀時拒寫, 可解讀者依既有規則', function() {

        //rule, 基礎單位之交易規則
        let rule = { stepSize: 0.001, minQty: 0.001, minNotional: 20 }
        let unitA = { rule, buffer: 0.1, units: 1 }

        //refuseAll, 以種子檔套各改法為舊檔, 本次較佳(99%)亦須reject(E_PARSE)且舊檔逐位元組不變; extra為本次之選項
        let refuseAll = async (tag, muts, extra = {}) => {
            let fdData = path.resolve(fdTmp, `basis-bad-${tag}`)
            let s = await seed(fdData)
            for (let [k, mut] of muts) {
                let o = JSON.parse(s.bytes.toString('utf8'))
                mut(o)
                let content = Buffer.from(JSON.stringify(o), 'utf8')
                fs.writeFileSync(s.fp, content)
                await rejectsFixed(solve(fdData, { funRunStrategyCustom: capped(stub('99.00%')), ...extra }), MSG_READ, 'E_PARSE', `${tag} ${k}`)
                assertKept(fdData, s, content, `${tag} ${k}`)
            }
        }

        //setS, 改法: settings之鍵k設為v
        let setS = (k, v) => (o) => {
            o.settings[k] = v
        }

        it('settings缺漏或非物件', async function() {
            let muts = [['absent', (o) => delete o.settings]]
            for (let v of [null, 'x', 5, true, []]) {
                muts.push([JSON.stringify(v), (o) => Object.assign(o, { settings: v })])
            }
            await refuseAll('settings', muts)
        })

        it('summary非物件(比較所需之績效欄取不到)', async function() {
            await refuseAll('summary', [['string', (o) => Object.assign(o, { summary: 'x' })], ['array', (o) => Object.assign(o, { summary: [] })]])
        })

        it('settings.unit有值而無法解析(型別不合、缺欄、值不合): 本次未給unit與給unit皆拒', async function() {
            let bad = [
                'x', 5, true, false, 0, '', [], {}, { rule: null },
                { rule: { minQty: 0.001, minNotional: 20 } },
                { rule: { ...rule, stepSize: -1 } },
                { rule: { ...rule, minQty: 'abc' } },
                { rule: { ...rule, minNotional: 0 } },
                { rule, buffer: -0.1 },
                { rule, buffer: 'x' },
                { rule, units: 0 },
                { rule, units: 1.5 },
            ]
            let muts = bad.map((v) => [JSON.stringify(v), setS('unit', v)])
            await refuseAll('unit-none', muts)
            await refuseAll('unit-given', muts, { unit: unitA })
        })

        it('settings.timeBasis不在允許集合或型別不合', async function() {
            await refuseAll('time', ['SPAN', 'garbage', '', 5, true, {}, ['open']].map((v) => [JSON.stringify(v), setS('timeBasis', v)]))
        })

        it('timeBasis為span而intervalSec缺漏、型別不合或非正整數: 本次open與span皆拒', async function() {
            let span = (iv) => (o) => {
                o.settings.timeBasis = 'span'
                if (iv !== undefined) {
                    o.settings.intervalSec = iv
                }
            }
            let muts = [undefined, null, 0, -1, 1.5, 'abc', true, [14400]].map((v) => [`iv ${JSON.stringify(v)}`, span(v)])
            await refuseAll('span-open', muts)
            await refuseAll('span-span', muts, { intervalSec: 14400, timeBasis: 'span' })
        })

        it('一項口徑可解讀而不同、另一項無法解讀: 仍拒(不因口徑不同而覆寫)', async function() {
            await refuseAll('mixed', [
                ['unit-diff-time-bad', (o) => Object.assign(o.settings, { unit: unitA, timeBasis: 'garbage' })],
                ['time-diff-unit-bad', (o) => Object.assign(o.settings, { unit: 'x', timeBasis: 'span', intervalSec: 14400 })],
            ])
        })

        it('可解讀且同口徑者照舊比較(較差不寫、較佳覆寫): 缺或null之timeBasis與unit、open時不看intervalSec、span之intervalSec為數字字串、unit以字串寫法同值', async function() {
            let cases = [
                ['time-null', {}, setS('timeBasis', null)],
                ['unit-null', {}, setS('unit', null)],
                ['open-bad-interval', {}, (o) => Object.assign(o.settings, { timeBasis: 'open', intervalSec: 'abc' })],
                ['span-string', { intervalSec: 14400, timeBasis: 'span' }, setS('intervalSec', '14400')],
                ['unit-strings', { unit: unitA }, setS('unit', { rule: { stepSize: '0.001', minQty: '0.001', minNotional: '20' }, buffer: '0.1', units: '1', note: 'x' })],
            ]
            for (let [tag, extra, mut] of cases) {
                let fdData = path.resolve(fdTmp, `basis-same-${tag}`)
                await solve(fdData, { funRunStrategyCustom: stub('20.00%'), ...extra })
                let fp = path.resolve(fdData, listAll(fdData)[0])
                let o = JSON.parse(fs.readFileSync(fp, 'utf8'))
                mut(o)
                let content = JSON.stringify(o)
                fs.writeFileSync(fp, content, 'utf8')
                await solve(fdData, { funRunStrategyCustom: stub('10.00%'), ...extra })
                assert.strictEqual(fs.readFileSync(fp, 'utf8'), content, `${tag} 較差不寫`)
                await solve(fdData, { funRunStrategyCustom: stub('30.00%'), ...extra })
                assert.strictEqual(rEqIn(fp), '30.00%', `${tag} 較佳覆寫`)
                assert.strictEqual(listAll(fdData).length, 1, tag)
            }
        })

        it('可解讀而口徑不同者照舊覆寫(較差亦然): 舊檔有unit而本次未給(此時才載入解析)、舊檔無unit而本次有、單位數不同、span之秒數不同', async function() {
            let cases = [
                ['old-unit', { unit: unitA }, {}],
                ['new-unit', {}, { unit: unitA }],
                ['units', { unit: unitA }, { unit: { ...unitA, units: 2 } }],
                ['span-sec', { intervalSec: 14400, timeBasis: 'span' }, { intervalSec: 86400, timeBasis: 'span' }],
            ]
            for (let [tag, a, b] of cases) {
                let fdData = path.resolve(fdTmp, `basis-diff-${tag}`)
                await solve(fdData, { funRunStrategyCustom: stub('90.00%'), ...a })
                let fp = path.resolve(fdData, listAll(fdData)[0])
                await solve(fdData, { funRunStrategyCustom: stub('5.00%'), ...b })
                assert.strictEqual(rEqIn(fp), '5.00%', tag)
                assert.strictEqual(listAll(fdData).length, 1, tag)
            }
        })

        it('舊檔有unit而回測套件取不到buildBaseUnitNotional(子行程以解析鉤子模擬): 未給unit之本次亦reject(E_PARSE), 舊檔不變', function() {
            if (typeof nodeModule.register !== 'function') {
                this.skip()
            }
            let r = spawnSync(process.execPath, [path.resolve('./test/tools/noBaseUnitRun.mjs'), path.resolve(fdTmp, 'nobu-old'), 'oldunit'], { windowsHide: true, encoding: 'utf8', timeout: 25000 })
            assert.strictEqual(r.status, 0, r.stderr)
            let out = JSON.parse(r.stdout.trim().split('\n').pop())
            assert.strictEqual(out.hook, 'blocked', '前提: 鉤子生效')
            assert.deepStrictEqual(out.oldUnit, { message: MSG_READ, code: 'E_PARSE', kept: true, nFiles: 1 })
        })

    })

    describe('WS-FW-07 策略夾為指向資料夾之連結時寫入端與讀取端皆拒', function() {

        //mkTarget, 建指向處(內含一個策略檔與一般檔), 回傳{fdReal, snapshot}
        let mkTarget = async (tag) => {
            let fdReal = path.resolve(fdTmp, `${tag}-target`)
            await seed(fdReal)
            fs.writeFileSync(path.resolve(fdReal, 'keep.txt'), tag, 'utf8')
            let snapshot = () => listAll(fdReal).map((n) => [n, fs.readFileSync(path.resolve(fdReal, n), 'utf8')])
            return { fdReal, before: snapshot(), snapshot }
        }

        //chkBoth, 寫入端與讀取端皆以固定訊息拒絕連結fdLink, 指向處不變
        let chkBoth = async (fdLink, t, tag) => {
            await rejectsFixed(solve(fdLink, { funRunStrategyCustom: capped(stub('99.00%')) }, dNone()), MSG_LINK_DATA, undefined, tag)
            for (let fromContent of ['auto', 'content', 'filename']) {
                assert.throws(() => readStrategies(fdLink, { fromContent, readContent: true }), (err) => err.message === MSG_LINK_FD && err.code === undefined, `${tag} ${fromContent}`)
            }
            assert.deepStrictEqual(t.snapshot(), t.before, `${tag} 指向處不變`)
        }

        it('junction(posix為符號連結), 含尾端帶分隔字元之寫法: 寫入先於載入數據即拒, 讀取throw, 指向處不變', async function() {
            let t = await mkTarget('junc')
            let fdLink = path.resolve(fdTmp, 'junc-link')
            fs.symlinkSync(t.fdReal, fdLink, 'junction')
            try {
                await chkBoth(fdLink, t, 'junction')
                await chkBoth(`${fdLink}${path.sep}`, t, 'trailing-sep')
                await chkBoth(path.relative(process.cwd(), fdLink), t, 'relative')
                assert.strictEqual(readStrategies(t.fdReal, { fromContent: 'content' }).length, 1, '前提: 指向處本身可讀')
            }
            finally {
                rmLink(fdLink)
            }
        })

        it('掛載點型目錄連結(lstat回報為資料夾): 寫入與讀取皆拒, 指向處不變', async function() {
            if (!bWin) {
                this.skip()
            }
            let t = await mkTarget('mount')
            let fdLink = path.resolve(fdTmp, 'mount-link')
            if (!mkMountPoint(t.fdReal, fdLink)) {
                this.skip()
            }
            try {
                let st = fs.lstatSync(fdLink)
                assert.ok(st.isDirectory() && !st.isSymbolicLink(), '前提: lstat回報為資料夾')
                assert.deepStrictEqual(listAll(fdLink), listAll(t.fdReal), '前提: 指向處')
                await chkBoth(fdLink, t, 'mount-point')
                for (let suffix of ['\\', '\\.', '/.', '\\.\\']) { //尾端帶分隔字元或'.'段: wsemi之fsIsFolder對末段'.'不核對掛載點, 須先以path.resolve正規化
                    await chkBoth(`${fdLink}${suffix}`, t, `mount-point ${suffix}`)
                }
            }
            finally {
                rmLink(fdLink)
            }
        })

        it('三個上層進入點於入口拒收: estimPicks不呼叫回呼, estimComps先於comps段數檢查, estimFinder不讀任何選項', async function() {
            let t = await mkTarget('entry')
            let fdLink = path.resolve(fdTmp, 'entry-link')
            fs.symlinkSync(t.fdReal, fdLink, 'junction')
            try {
                let called = []
                let funPickKeys = () => {
                    called.push('pick')
                    return [K]
                }
                let funFilterKeysNorm = async (ks) => {
                    called.push('filter')
                    return ks
                }
                let opt = { ...optQuick, funRunStrategyCustom: stub(), funFilterKeysNorm }
                await rejectsFixed(estimPicks(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', funPickKeys, fdLink, opt), MSG_LINK_DATA, undefined, 'picks')
                assert.deepStrictEqual(called, [])
                await rejectsFixed(estimComps(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', '1,0', fdLink, { ...optQuick }), MSG_LINK_DATA, undefined, 'comps')
                let read = []
                let optF = {}
                for (let k of ['mode', 'timeStart', 'timeEnd', 'comps']) {
                    Object.defineProperty(optF, k, {
                        enumerable: true,
                        get: () => {
                            read.push(k)
                            return undefined
                        },
                    })
                }
                await rejectsFixed(estimFinder(ott, name, symbol, interval, d.fdOhlc, d.fdParam, fdLink, optF), MSG_LINK_DATA, undefined, 'finder')
                assert.deepStrictEqual(read, [])
                assert.deepStrictEqual(t.snapshot(), t.before)
            }
            finally {
                rmLink(fdLink)
            }
        })

        it('進入點檢測之後、建夾之前才成為連結者同樣拒收', async function() {
            let t = await mkTarget('late')
            let fdLink = path.resolve(fdTmp, 'late-link')
            let opt = { ...optQuick, funRunStrategyCustom: capped(stub('99.00%')) }
            delete opt.thsTp
            let made = false
            Object.defineProperty(opt, 'thsTp', {
                enumerable: true,
                get: () => {
                    if (!made) {
                        made = true
                        fs.symlinkSync(t.fdReal, fdLink, 'junction')
                    }
                    return [3]
                },
            })
            try {
                let dd = dNone()
                await rejectsFixed(estimKeys(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', [K], fdLink, opt), MSG_LINK_DATA, undefined, 'late')
                assert.ok(made, '前提: 連結於進入點檢測之後建立')
                assert.deepStrictEqual(t.snapshot(), t.before)
            }
            finally {
                rmLink(fdLink)
            }
        })

        it('策略夾本身之狀態讀不到(跟進連結者讀得到): 四個進入點皆先於載入數據與呼叫回呼即以讀不到之訊息與code拒收, 不報為連結, 既有檔不變; 恢復後照常', async function() {
            let t = await mkTarget('unread')
            let fdLink = path.resolve(fdTmp, 'unread-link')
            fs.symlinkSync(t.fdReal, fdLink, 'junction')
            try {
                let dd = dNone()
                let called = []
                let funPickKeys = () => {
                    called.push('pick')
                    return [K]
                }
                let opt = { ...optQuick, funRunStrategyCustom: capped(stub('99.00%')) }
                let entries = {
                    estimKeys: (fd) => solve(fd, opt, dd),
                    estimPicks: (fd) => estimPicks(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', funPickKeys, fd, opt),
                    estimComps: (fd) => estimComps(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', '1,0', fd, opt),
                    estimFinder: (fd) => estimFinder(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, fd, opt),
                }
                for (let [k, f] of Object.entries(entries)) {
                    for (let fd of [t.fdReal, fdLink]) { //實體資料夾, 與確為連結者
                        for (let code of ['EPERM', 'EACCES', 'EBUSY', 'EMFILE']) {
                            let st = {}
                            await withFs({ lstatSync: failAt(fd, code, st) }, () => rejectsFixed(f(fd), MSG_LIST, code, `${k} ${code}`))
                            assert.ok(st.hits > 0, k)
                        }
                    }
                }
                assert.deepStrictEqual(called, [])
                assert.deepStrictEqual(t.snapshot(), t.before)
                await rejectsFixed(solve(fdLink, opt, dd), MSG_LINK_DATA, undefined, '讀得到之連結照舊報為連結')
                await solve(t.fdReal, { funRunStrategyCustom: stub('99.00%') })
                assert.notDeepStrictEqual(t.snapshot(), t.before, '恢復後照常寫入')
            }
            finally {
                rmLink(fdLink)
            }
        })

        it('跟隨連結後之狀態讀不到(本身亦讀不到, 或只有本身讀得到): 四個進入點皆先於載入數據與呼叫回呼即以讀不到之訊息與code拒收, 不當成不存在而往下走, 既有檔不變', async function() {
            let t = await mkTarget('unread-both')
            let fdLink = path.resolve(fdTmp, 'unread-both-link')
            let fdNew = path.resolve(fdTmp, 'unread-both-new') //尚不存在者: 狀態讀不到時同樣無從得知
            fs.symlinkSync(t.fdReal, fdLink, 'junction')
            try {
                let dd = dNone()
                let called = []
                let funPickKeys = () => {
                    called.push('pick')
                    return [K]
                }
                let opt = { ...optQuick, funRunStrategyCustom: capped(stub('99.00%')) }
                let entries = {
                    estimKeys: (fd) => solve(fd, opt, dd),
                    estimPicks: (fd) => estimPicks(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', funPickKeys, fd, opt),
                    estimComps: (fd) => estimComps(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', '1,0', fd, opt),
                    estimFinder: (fd) => estimFinder(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, fd, opt),
                }
                for (let [k, f] of Object.entries(entries)) {
                    for (let fd of [t.fdReal, fdLink, fdNew]) {
                        for (let code of ['EPERM', 'EACCES', 'EBUSY', 'EMFILE']) {
                            for (let both of [true, false]) {
                                let st = {}
                                let stL = { hits: 0 }
                                let patches = { statSync: failAt(fd, code, st), ...(both ? { lstatSync: failAt(fd, code, stL) } : {}) }
                                await withFs(patches, () => rejectsFixed(f(fd), MSG_LIST, code, `${k} ${code} ${both}`))
                                assert.deepStrictEqual([stL.hits, st.hits], both ? [1, 0] : [0, 1], k) //本身之狀態先讀, 讀不到即拒收; 本身讀得到者由跟隨後之狀態拒收
                            }
                        }
                    }
                }
                assert.deepStrictEqual(called, [])
                assert.deepStrictEqual(t.snapshot(), t.before)
                assert.ok(!fs.existsSync(fdNew), '不建立資料夾')
                await solve(fdNew, { funRunStrategyCustom: stub('99.00%') })
                assert.strictEqual(listAll(fdNew).length, 1, '恢復後照常建立並寫入')
            }
            finally {
                rmLink(fdLink)
            }
        })

        //watchOpt, 以存取器包裝選項物件: 各鍵之讀取次序記於reads, 供斷言策略夾之檢測先於任何選項之讀取
        let watchOpt = (o) => {
            let reads = []
            let opt = {}
            for (let k of [...Object.keys(o), 'random', 'mode', 'timeStart', 'timeEnd', 'comps', 'funFilterKeysNorm', 'funFilterKeysIndex', 'funFilterKeysVolumn']) {
                Object.defineProperty(opt, k, {
                    enumerable: true,
                    configurable: true,
                    get: () => {
                        reads.push(k)
                        return o[k]
                    },
                })
            }
            return { opt, reads }
        }

        //entriesOf, 四個進入點(數據資料夾不存在: 錯誤須先於載入數據), 引數為(fdData, opt)
        let entriesOf = (dd, funPickKeys) => ({
            estimKeys: (fd, opt) => estimKeys(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', [K], fd, opt),
            estimPicks: (fd, opt) => estimPicks(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', funPickKeys, fd, opt),
            estimComps: (fd, opt) => estimComps(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', '1,0', fd, opt),
            estimFinder: (fd, opt) => estimFinder(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, fd, opt),
        })

        it('本身之狀態讀不到而跟隨連結後不是資料夾(既有之檔案、尚不存在、懸空連結): 四個進入點於入口即以讀不到之訊息與code拒收, 不報為建夾失敗, 不建立資料夾, 不讀任何選項; 恢復後照舊', async function() {
            let fpFile = path.resolve(fdTmp, 'self-file')
            let fdNew = path.resolve(fdTmp, 'self-new')
            let fdGone = path.resolve(fdTmp, 'self-gone')
            let fdLink = path.resolve(fdTmp, 'self-gone-link')
            fs.writeFileSync(fpFile, 'f', 'utf8')
            fs.mkdirSync(fdGone)
            fs.symlinkSync(fdGone, fdLink, 'junction')
            fs.rmdirSync(fdGone)
            try {
                let called = []
                let entries = entriesOf(dNone(), () => {
                    called.push('pick')
                    return [K]
                })
                for (let [k, f] of Object.entries(entries)) {
                    for (let fd of [fpFile, fdNew, fdLink]) {
                        for (let code of ['EPERM', 'EACCES', 'EBUSY', 'EMFILE']) {
                            let tag = `${k} ${path.basename(fd)} ${code}`
                            let st = {}
                            let { opt, reads } = watchOpt({ ...optQuick, funRunStrategyCustom: stub() })
                            await withFs({ lstatSync: failAt(fd, code, st) }, () => rejectsFixed(f(fd, opt), MSG_LIST, code, tag))
                            assert.strictEqual(st.hits, 1, tag)
                            assert.deepStrictEqual(reads, [], `${tag} 不讀選項`)
                        }
                    }
                }
                assert.deepStrictEqual(called, [])
                assert.ok(!fs.existsSync(fdNew), '不建立資料夾')
                assert.ok(!fs.existsSync(fdGone), '不經懸空連結建立所指之資料夾')
                assert.strictEqual(fs.readFileSync(fpFile, 'utf8'), 'f')
                await rejectsFixed(solve(fpFile, {}, dNone()), MSG_CREATE, [undefined, 'EEXIST', 'ENOTDIR'], '讀得到之檔案照舊報為建夾失敗')
                await solve(fdNew)
                assert.strictEqual(listAll(fdNew).length, 1, '恢復後照常建立並寫入')
            }
            finally {
                rmLink(fdLink)
            }
        })

        it('進入點檢測之後、建夾之前才變為讀不到者: 以讀不到之訊息與code拒收, 不先建出資料夾', async function() {
            for (let code of ['EPERM', 'EMFILE']) {
                let fdNew = path.resolve(fdTmp, `late-new-${code}`)
                let on = false
                let opt = { ...optQuick, funRunStrategyCustom: stub() }
                Object.defineProperty(opt, 'thsTp', {
                    enumerable: true,
                    get: () => {
                        on = true
                        return [3]
                    },
                })
                let dd = dNone()
                let fail = (orig) => (p, ...args) => {
                    if (on && typeof p === 'string' && path.resolve(p) === fdNew) {
                        throw sysErr(code, p)
                    }
                    return orig(p, ...args)
                }
                await withFs({ lstatSync: fail }, () => rejectsFixed(estimKeys(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', [K], fdNew, opt), MSG_LIST, code, code))
                assert.ok(on, '前提: 進入點檢測之後才讀不到')
                assert.ok(!fs.existsSync(fdNew), `${code} 不建立資料夾`)
            }
        })

        it('策略夾之檢測先於任何選項之讀取: 狀態讀不到(本身, 或跟隨連結後)之實體資料夾與連結, 四個進入點皆不讀選項; 對照: 檢測通過者會讀', async function() {
            let t = await mkTarget('order')
            let fdLink = path.resolve(fdTmp, 'order-link')
            fs.symlinkSync(t.fdReal, fdLink, 'junction')
            try {
                let entries = entriesOf(dNone(), () => [K])
                for (let [k, f] of Object.entries(entries)) {
                    for (let fd of [t.fdReal, fdLink]) {
                        for (let fn of ['lstatSync', 'statSync']) {
                            let { opt, reads } = watchOpt({ ...optQuick, funRunStrategyCustom: stub() })
                            await withFs({ [fn]: failAt(fd, 'EPERM', {}) }, () => rejectsFixed(f(fd, opt), MSG_LIST, 'EPERM', `${k} ${fn}`))
                            assert.deepStrictEqual(reads, [], `${k} ${fn}`)
                        }
                    }
                    let { opt, reads } = watchOpt({ ...optQuick, funRunStrategyCustom: capped(stub()) })
                    await f(t.fdReal, opt).catch(() => {}) //數據資料夾不存在而失敗
                    assert.ok(reads.length > 0, `對照 ${k}`)
                }
                assert.deepStrictEqual(t.snapshot(), t.before)
            }
            finally {
                rmLink(fdLink)
            }
        })

        it('寫入端之實跑(24案): 對策略夾本身與其下各檔之取狀態與讀檔逐次注入失敗, 較差之新解一律不覆寫, 較佳者為成功取代或reject而舊檔不變; 皆不留暫存檔、不報為連結', async function() {
            let n = 0
            let outs = new Set()
            for (let [tag, rEq] of [['worse', '5.00%'], ['better', '99.00%']]) {
                for (let fn of ['lstatSync', 'statSync', 'readFileSync']) {
                    for (let self of [true, false]) {
                        for (let code of ['EPERM', 'EMFILE']) {
                            n++
                            let id = `${tag} ${fn} ${self ? 'folder' : 'files'} ${code}`
                            let fdData = path.resolve(fdTmp, `live-${n}`)
                            let s = await seed(fdData)
                            let hit = (p) => typeof p === 'string' && isUnder(p, fdData) && (path.resolve(p) === fdData) === self
                            let st = { calls: 0, hits: 0 }

                            //run, nth為注入之次(0起; null為每次), 未給(undefined)為不注入而只計次
                            let run = async (nth) => {
                                fs.writeFileSync(s.fp, s.bytes) //還原為種子
                                st.calls = 0
                                st.hits = 0
                                let err = null
                                let patch = (orig) => (p, ...args) => {
                                    if (hit(p)) {
                                        let k = st.calls
                                        st.calls++
                                        if (nth === null || nth === k) {
                                            st.hits++
                                            throw sysErr(code, p)
                                        }
                                    }
                                    return orig(p, ...args)
                                }
                                await withFs({ [fn]: patch }, () => solve(fdData, { funRunStrategyCustom: capped(stub(rEq), 1e9) })).catch((e) => {
                                    err = e
                                })
                                return err
                            }

                            assert.strictEqual(await run(undefined), null, `${id} 前提: 不注入時成功`)
                            let n0 = st.calls
                            for (let nth of [...Array(Math.min(n0, 5)).keys(), null]) {
                                let err = await run(nth)
                                assert.strictEqual(st.hits > 0, n0 > 0, `${id} ${nth} 命中`)
                                assert.deepStrictEqual(listAll(fdData), [s.name], `${id} ${nth} 不留暫存檔`)
                                if (err !== null) {
                                    assert.ok([MSG_LIST, MSG_READ, MSG_WRITE, MSG_CREATE].includes(err.message), `${id} ${nth} ${err.message}`)
                                    assert.strictEqual(err.code, code, `${id} ${nth}`)
                                }
                                if (err !== null || tag === 'worse') {
                                    assertKept(fdData, s, s.bytes, `${id} ${nth}`)
                                }
                                else {
                                    assert.strictEqual(rEqIn(s.fp), rEq, `${id} ${nth} 成功者須已取代`)
                                }
                                outs.add(`${tag} ${err === null ? 'ok' : 'reject'}`)
                            }
                        }
                    }
                }
            }
            assert.strictEqual(n, 24)
            assert.deepStrictEqual([...outs].sort(), ['better ok', 'better reject', 'worse ok', 'worse reject']) //注入確實改變結局, 亦有不受影響者
        })

        it('連結檢測(chkNotLinkFolder): 所指不存在或不可能存在之錯誤碼不算讀不到(放行), 其餘皆以讀不到之訊息throw; 空字串與含NUL者不查', async function() {
            let fd = path.resolve(fdTmp, 'codes')
            fs.mkdirSync(fd, { recursive: true })
            for (let code of ['ENOENT', 'ENOTDIR', 'ELOOP', 'ENAMETOOLONG']) {
                let st = {}
                await withFs({ statSync: failAt(fd, code, st) }, async () => chkNotLinkFolder(fd, 'fdData'))
                assert.strictEqual(st.hits, 1, code)
                await withFs({ lstatSync: failAt(fd, code, st) }, async () => chkNotLinkFolder(fd, 'fdData')) //本身之狀態同一判準
                assert.strictEqual(st.hits, 1, `${code} 本身`)
            }
            let codeUnknown //wsemi之chkFsResult是否轉帶UNKNOWN依其版本而異, 以所裝者實際交出之值為準; 訊息皆相同
            try {
                chkFsResult({ error: sysErr('UNKNOWN') }, MSG_LIST)
            }
            catch (err) {
                codeUnknown = err.code
            }
            for (let code of ['EPERM', 'EACCES', 'EBUSY', 'EMFILE', 'ENFILE', 'EIO', 'UNKNOWN']) {
                await withFs({ statSync: failAt(fd, code, {}) }, () => rejectsFixed((async () => chkNotLinkFolder(fd, 'fdData'))(), MSG_LIST, code === 'UNKNOWN' ? codeUnknown : code, code))
            }
            for (let p of ['', 'a\0b']) {
                chkNotLinkFolder(p, 'fd') //空字串與含NUL者不是路徑: 不查而放行, 由呼叫端各自處置(readStrategies照舊回空陣列)
            }
        })

        it('求解期間策略夾本身之狀態於任一次讀不到(一次即復原, 或其後皆失敗)者皆不報為連結, 較差之新解不改動既有檔; 進入點檢測之後才讀不到者亦以讀不到之訊息拒收', async function() {
            let fdData = path.resolve(fdTmp, 'unread-nth')
            let s = await seed(fdData)
            let st = {}
            let run = () => solve(fdData, { funRunStrategyCustom: capped(stub('5.00%'), 1e9) })
            await withFs({ lstatSync: failAt(fdData, 'EPERM', st, []) }, run)
            let n0 = st.calls
            assert.ok(n0 >= 2, `${n0}`)
            let msgs = []
            for (let i = 1; i <= n0; i++) {
                for (let nths of [[i], Array.from({ length: 200 }, (_, j) => i + j)]) {
                    let err = null
                    await withFs({ lstatSync: failAt(fdData, 'EPERM', st, nths) }, run).catch((e) => {
                        err = e
                    })
                    assert.ok(st.hits > 0)
                    assert.notStrictEqual(err && err.message, MSG_LINK_DATA, `第${i}次起 ${nths.length}`)
                    assert.ok(err === null || err.code === 'EPERM', `第${i}次起 ${nths.length} ${err && err.message}`)
                    msgs.push(`${i} ${err === null ? '' : err.message}`)
                    assertKept(fdData, s, s.bytes, `第${i}次起 ${nths.length}`)
                }
            }
            assert.ok(msgs.some((v) => v.startsWith('1 ') && v.endsWith(MSG_LIST)) && msgs.some((v) => !v.startsWith('1 ') && v.endsWith(MSG_LIST)), JSON.stringify(msgs))
        })

        it('上層路徑經連結而策略夾為實體資料夾者照常寫入與讀取', async function() {
            let fdReal = path.resolve(fdTmp, 'parent-target')
            let fdLink = path.resolve(fdTmp, 'parent-link')
            fs.mkdirSync(path.resolve(fdReal, 'existing'), { recursive: true })
            fs.symlinkSync(fdReal, fdLink, 'junction')
            try {
                for (let sub of ['existing', 'created']) {
                    let fdData = path.resolve(fdLink, sub)
                    await solve(fdData)
                    assert.strictEqual(readStrategies(fdData).length, 1, sub)
                    assert.strictEqual(listAll(path.resolve(fdReal, sub)).length, 1, sub)
                }
            }
            finally {
                rmLink(fdLink)
            }
        })

        it('非指向資料夾之情形行為不變: 指向已不存在資料夾之連結(寫入端reject建夾訊息、讀取端回空陣列)、檔案、不存在、非字串、含NUL之路徑讀取回空陣列', async function() {
            let fdReal = path.resolve(fdTmp, 'dang-target')
            let fdLink = path.resolve(fdTmp, 'dang-link')
            fs.mkdirSync(fdReal)
            fs.symlinkSync(fdReal, fdLink, 'junction')
            fs.rmdirSync(fdReal)
            let fpFile = path.resolve(fdTmp, 'a-file')
            fs.writeFileSync(fpFile, 'f', 'utf8')
            try {
                await rejectsFixed(solve(fdLink, {}, dNone()), MSG_CREATE, [undefined, 'ENOENT', 'EEXIST', 'ENOTDIR'], 'dangling') //錯誤碼由wsemi之建夾決定: 1.9.125不帶, 其後版本以ENOTDIR表示該路徑已有而不是資料夾
                for (let [tag, fd] of [['dangling', fdLink], ['file', fpFile], ['absent', path.resolve(fdTmp, 'nowhere')], ['undefined', undefined], ['number', 5], ['nul', `${fdTmp}\0x`]]) {
                    assert.deepStrictEqual(readStrategies(fd), [], tag)
                }
            }
            finally {
                rmLink(fdLink)
            }
        })

    })

})
