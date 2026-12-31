import assert from 'assert'
import fs from 'fs'
import path from 'path'
import readStrategies from '../src/readStrategies.mjs'
import genStrategyFileName from '../src/genStrategyFileName.mjs'
import genTid from '../src/genTid.mjs'
import calcLevelNumTrade from '../src/calcLevelNumTrade.mjs'
import cont from '../src/cont.mjs'
import { buildFdTmp } from './unit-setup.mjs'
import { withFs, sysErr, failAt, rejectsFixed, holdFile } from './tools/strategyFs.mjs'


//規格來源: src/readStrategies.mjs
//  readStrategies(fd, opt): 列舉fd第1層之檔案並解析策略資訊
//    fd非資料夾時回傳[], 資料夾內無檔案時回傳[]
//    僅列檔案, 資料夾不列入(fsTreeFolder以levelLimit為1列舉第1層, 故子資料夾內檔案亦不列入)
//    opt.fromContent決定解析來源, 可選'filename'|'content'|'auto'(預設):
//      'filename': 主檔名(只剔除尾端之'.json')依cont.dlmPkgs切段, 依序為tid、levelNumTrade與
//        rEquivalentCumuProfitOrLossFinalNormYear, 三者皆為字串, 缺段者為空字串, 切不出tid者略過
//      'content': 讀檔內json之tid、tkid、levelNumTrade與summary.rEquivalentCumuProfitOrLossFinalNormYear,
//        levelNumTrade轉為字串, 無tkid欄位時由tid與levelNumTrade組出, 非合法json或無tid者略過
//      'auto': 檔名符合`^(long|short)_\d+_[0-9a-f]{16}\.json$`者走'content', 其餘走'filename'
//    tid再依cont.dlmSeps切段, 首段為mode, 其餘為ps
//    tkid為`${tid}:${levelNumTrade}`
//    opt.readContent為true時以data提供檔案內容
//    fd之狀態讀不到、列舉失敗, 或須讀內容之策略檔讀取失敗(ENOENT以外)時throw固定訊息'failed to read the strategy folder', 系統有提供錯誤碼時在err.code(規則帳本WS-RS-01、WS-RS-02、WS-RS-04)


let fdTmp = buildFdTmp('readStrategies')


let settings = { uIni: 1000 }


//buildFd: 建立空資料夾並回傳路徑
let buildFd = (fd) => {
    let p = path.resolve(fdTmp, fd)
    fs.mkdirSync(p, { recursive: true })
    return p
}


//writeStrategyNew: 以genStrategyFileName之雜湊檔名規則寫出策略檔, 內容含識別欄位(同estimKeys所寫出者)
let writeStrategyNew = (fdData, keys, numTrade, rEq, extra = {}) => {
    let summary = {
        numTrade,
        rEquivalentCumuProfitOrLossFinalNormYear: rEq,
    }
    let fn = genStrategyFileName('btc', '4hr', 'long', keys, settings, summary)
    let tid = genTid('btc', '4hr', 'long', keys)
    let levelNumTrade = calcLevelNumTrade(numTrade)
    let content = {
        tid,
        tkid: `${tid}:${levelNumTrade}`,
        levelNumTrade,
        mode: 'long',
        summary,
        ...extra,
    }
    fs.writeFileSync(path.resolve(fdData, fn), JSON.stringify(content), 'utf8')
    return { fn, tid, levelNumTrade, content }
}


//writeStrategyLegacy: 以舊式`${tid} ⊙ ${levelNumTrade} ⊙ ${rEq}.json`檔名規則寫出策略檔
let writeStrategyLegacy = (fdData, keys, numTrade, rEq, content = {}) => {
    let tid = genTid('btc', '4hr', 'long', keys)
    let levelNumTrade = calcLevelNumTrade(numTrade)
    let fn = `${tid}${cont.dlmPkgs}${levelNumTrade}${cont.dlmPkgs}${rEq}.json`
    fs.writeFileSync(path.resolve(fdData, fn), JSON.stringify(content), 'utf8')
    return { fn, tid, levelNumTrade }
}


describe('readStrategies', function() {

    after(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
    })

    describe('新格式(雜湊檔名, auto走content)', function() {

        it('讀出genStrategyFileName所寫之策略檔, 各欄位取自檔內json', function() {
            let fd = buildFd('new-basic')
            let keys = ['btc_price_4hr_ma_1day']
            let { fn, tid } = writeStrategyNew(fd, keys, 30, '31.25%')

            let ss = readStrategies(fd)
            assert.strictEqual(ss.length, 1)
            assert.strictEqual(ss[0].name, fn)
            assert.strictEqual(ss[0].tid, tid)
            assert.strictEqual(ss[0].levelNumTrade, '12')
            assert.strictEqual(ss[0].tkid, `${tid}:12`)
            assert.strictEqual(ss[0].rEquivalentCumuProfitOrLossFinalNormYear, '31.25%')
        })

        it('levelNumTrade與等效年化盈虧皆轉為與檔名反解一致之字串', function() {
            let fd = buildFd('new-str')
            writeStrategyNew(fd, ['aa'], 30, '31.25%')

            let ss = readStrategies(fd)
            assert.strictEqual(typeof ss[0].levelNumTrade, 'string')
            assert.strictEqual(typeof ss[0].rEquivalentCumuProfitOrLossFinalNormYear, 'string')
        })

        it('tid依dlmSeps拆為mode與ps', function() {
            let fd = buildFd('new-modeps')
            //keys經genTid縮寫後為p_ma_1day與i_rsi_4hr
            writeStrategyNew(fd, ['btc_price_4hr_ma_1day', 'btc_index_rsi_4hr'], 30, '10%')

            let ss = readStrategies(fd)
            assert.strictEqual(ss[0].mode, 'long')
            assert.deepStrictEqual(ss[0].ps, ['p_ma_1day', 'i_rsi_4hr'])
        })

        it('ps依分隔字串原樣切開tid: 各段之前後空白與空段皆保留, 與tid一致(WS-RS-05)', function() {
            for (let [tag, ks] of [['sp', [' ma ', 'rsi ', '  kd']], ['empty', ['', 'ma', '']], ['near', ['║ ma', 'a║b']]]) {
                let fd = buildFd(`new-ps-${tag}`)
                let { tid } = writeStrategyNew(fd, ks, 30, '10%')
                let ss = readStrategies(fd)
                assert.strictEqual(ss[0].tid, tid, tag)
                assert.strictEqual(ss[0].mode, 'long', tag)
                assert.deepStrictEqual(ss[0].ps, ks, tag)
            }
        })

        it('內容無tkid欄位時由tid與levelNumTrade組出', function() {
            let fd = buildFd('new-notkid')
            let keys = ['aa']
            let summary = { numTrade: 30, rEquivalentCumuProfitOrLossFinalNormYear: '10%' }
            let fn = genStrategyFileName('btc', '4hr', 'long', keys, settings, summary)
            let tid = genTid('btc', '4hr', 'long', keys)
            fs.writeFileSync(path.resolve(fd, fn), JSON.stringify({ tid, levelNumTrade: 12, summary }), 'utf8')

            let ss = readStrategies(fd)
            assert.strictEqual(ss[0].tkid, `${tid}:12`)
        })

        it('同tid不同級距之策略檔各自為一筆, tkid不同', function() {
            let fd = buildFd('new-levels')
            let keys = ['aa']
            writeStrategyNew(fd, keys, 20, '10%') //級距11
            writeStrategyNew(fd, keys, 30, '20%') //級距12

            let ss = readStrategies(fd)
            assert.strictEqual(ss.length, 2)

            let tid = genTid('btc', '4hr', 'long', keys)
            let tkids = ss.map((v) => {
                return v.tkid
            }).sort()
            assert.deepStrictEqual(tkids, [`${tid}:11`, `${tid}:12`].sort())
        })

        it('雜湊檔名但內容非合法json者略過', function() {
            let fd = buildFd('new-badjson')
            writeStrategyNew(fd, ['aa'], 30, '10%')
            fs.writeFileSync(path.resolve(fd, 'long_12_0123456789abcdef.json'), 'not-a-json', 'utf8')

            let ss = readStrategies(fd)
            assert.strictEqual(ss.length, 1)
        })

        it('雜湊檔名但內容無tid欄位者略過', function() {
            let fd = buildFd('new-notid')
            fs.writeFileSync(path.resolve(fd, 'long_12_0123456789abcdef.json'), '{}', 'utf8')

            let ss = readStrategies(fd)
            assert.deepStrictEqual(ss, [])
        })

    })

    describe('舊格式(dlmPkgs檔名, auto走filename)', function() {

        it('讀出舊式檔名之策略檔, 各欄位可由檔名反解', function() {
            let fd = buildFd('legacy-basic')
            let keys = ['btc_price_4hr_ma_1day']
            let { fn, tid } = writeStrategyLegacy(fd, keys, 30, '31.25%')

            let ss = readStrategies(fd)
            assert.strictEqual(ss.length, 1)
            assert.strictEqual(ss[0].name, fn)
            assert.strictEqual(ss[0].tid, tid)
            assert.strictEqual(ss[0].levelNumTrade, '12')
            assert.strictEqual(ss[0].tkid, `${tid}:12`)
            assert.strictEqual(ss[0].rEquivalentCumuProfitOrLossFinalNormYear, '31.25%')
        })

        it('等效年化盈虧為負值時亦可正確反解', function() {
            let fd = buildFd('legacy-neg')
            writeStrategyLegacy(fd, ['aa'], 30, '-71.17%')

            let ss = readStrategies(fd)
            assert.strictEqual(ss[0].rEquivalentCumuProfitOrLossFinalNormYear, '-71.17%')
        })

        it('path為絕對路徑, 即使fd以相對路徑給予', function() {
            let fd = buildFd('legacy-abs')
            let { fn } = writeStrategyLegacy(fd, ['aa'], 30, '10%')

            let fdRel = path.relative(process.cwd(), fd)
            let ss = readStrategies(fdRel)
            assert.strictEqual(ss[0].path, path.resolve(fd, fn))
            assert.ok(path.isAbsolute(ss[0].path))
        })

        it('與舊檔名規則可往返: 由讀回之欄位可重組原檔名', function() {
            let fd = buildFd('legacy-roundtrip')
            let keys = ['btc_price_4hr_ma_1day', 'btc_index_rsi_4hr']
            let { fn } = writeStrategyLegacy(fd, keys, 300, '8.5%')

            let ss = readStrategies(fd)
            let s = ss[0]
            let fnRebuild = `${s.tid}${cont.dlmPkgs}${s.levelNumTrade}${cont.dlmPkgs}${s.rEquivalentCumuProfitOrLossFinalNormYear}.json`
            assert.strictEqual(fnRebuild, fn)
        })

        it('檔名與tid皆依分隔字串原樣切開: 各段之前後空白與空段保留, 由讀回之欄位可重組原檔名(WS-RS-05)', function() {
            let fd = buildFd('legacy-ps')
            let fns = [
                `long${cont.dlmSeps} ma ${cont.dlmSeps}${cont.dlmSeps}rsi${cont.dlmPkgs}12${cont.dlmPkgs}10%.json`,
                `long${cont.dlmSeps}ma${cont.dlmPkgs}${cont.dlmPkgs}10%.json`, //級距段為空: 不把等效年化當成級距
            ]
            fns.forEach((fn) => fs.writeFileSync(path.resolve(fd, fn), '{}', 'utf8'))
            fs.writeFileSync(path.resolve(fd, `${cont.dlmPkgs}12${cont.dlmPkgs}10%.json`), '{}', 'utf8') //tid段為空: 略過(不以級距為tid)

            let ss = readStrategies(fd)
            assert.deepStrictEqual(ss.map((s) => s.name).sort(), [...fns].sort())
            ss.forEach((s) => {
                assert.strictEqual(`${s.tid}${cont.dlmPkgs}${s.levelNumTrade}${cont.dlmPkgs}${s.rEquivalentCumuProfitOrLossFinalNormYear}.json`, s.name)
                assert.strictEqual([s.mode, ...s.ps].join(cont.dlmSeps), s.tid)
            })
            assert.deepStrictEqual(ss.find((s) => s.name === fns[0]).ps, [' ma ', '', 'rsi'])
            assert.deepStrictEqual(ss.find((s) => s.name === fns[1]).levelNumTrade, '')
        })

    })

    describe('新舊格式混存', function() {

        it('auto模式下新舊格式皆正確列舉', function() {
            let fd = buildFd('mixed')
            let { tid: tidNew } = writeStrategyNew(fd, ['btc_price_4hr_ma_1day'], 30, '10%')
            let { tid: tidLegacy } = writeStrategyLegacy(fd, ['btc_index_rsi_4hr'], 20, '20%')

            let ss = readStrategies(fd)
            assert.strictEqual(ss.length, 2)

            let tkids = ss.map((v) => {
                return v.tkid
            }).sort()
            assert.deepStrictEqual(tkids, [`${tidNew}:12`, `${tidLegacy}:11`].sort())
        })

    })

    describe('fromContent選項', function() {

        it('fromContent為\'filename\'時雜湊檔名不讀內容, 整個主檔名成為tid', function() {
            let fd = buildFd('fc-filename')
            let { fn } = writeStrategyNew(fd, ['aa'], 30, '10%')

            let ss = readStrategies(fd, { fromContent: 'filename' })
            assert.strictEqual(ss.length, 1)
            //雜湊檔名內無dlmPkgs, 故主檔名整段為tid, 其餘欄位為空字串
            assert.strictEqual(ss[0].tid, fn.slice(0, -5))
            assert.strictEqual(ss[0].levelNumTrade, '')
        })

        it('fromContent為\'content\'時舊式檔名亦讀內容, 內容具tid欄位者以內容為準', function() {
            let fd = buildFd('fc-content')
            let keys = ['btc_price_4hr_ma_1day']
            let tid = genTid('btc', '4hr', 'long', keys)
            writeStrategyLegacy(fd, keys, 30, '10%', {
                tid,
                tkid: `${tid}:12`,
                levelNumTrade: 12,
                summary: { numTrade: 30, rEquivalentCumuProfitOrLossFinalNormYear: '10%' },
            })

            let ss = readStrategies(fd, { fromContent: 'content' })
            assert.strictEqual(ss.length, 1)
            assert.strictEqual(ss[0].tid, tid)
            assert.strictEqual(ss[0].tkid, `${tid}:12`)
        })

        it('fromContent為\'content\'時內容無tid欄位者略過', function() {
            let fd = buildFd('fc-content-skip')
            writeStrategyLegacy(fd, ['aa'], 30, '10%', {}) //舊檔內容無識別欄位

            let ss = readStrategies(fd, { fromContent: 'content' })
            assert.deepStrictEqual(ss, [])
        })

        it('fromContent非三值之一時採\'auto\'', function() {
            let fd = buildFd('fc-fallback')
            let { tid } = writeStrategyNew(fd, ['aa'], 30, '10%')

            let ss = readStrategies(fd, { fromContent: 'xxx' })
            assert.strictEqual(ss.length, 1)
            assert.strictEqual(ss[0].tid, tid)
        })

    })

    describe('非策略檔名之處理', function() {

        it('不符檔名規則者仍列入, 缺少之段為空字串', function() {
            //僅要求切得出tid, 故單段檔名亦成立
            let fd = buildFd('loose')
            fs.writeFileSync(path.resolve(fd, 'plain.json'), '{}', 'utf8')

            let ss = readStrategies(fd)
            assert.strictEqual(ss.length, 1)
            assert.strictEqual(ss[0].tid, 'plain')
            assert.strictEqual(ss[0].levelNumTrade, '')
            assert.strictEqual(ss[0].rEquivalentCumuProfitOrLossFinalNormYear, '')
            assert.strictEqual(ss[0].tkid, 'plain:')
        })

        it('非json副檔名之檔案亦列入, 主檔名未剔除副檔名', function() {
            //僅剔除'.json', 故'.txt'留在tid內
            let fd = buildFd('ext')
            fs.writeFileSync(path.resolve(fd, 'foo.txt'), 'x', 'utf8')

            let ss = readStrategies(fd)
            assert.strictEqual(ss.length, 1)
            assert.strictEqual(ss[0].tid, 'foo.txt')
        })

        it('主檔名只剔除尾端之.json: 名稱內其他位置之.json保留, 由讀回之欄位可重組原檔名(WS-RS-05)', function() {
            let dl = cont.dlmPkgs
            for (let [i, [fn, tid, lv, rEq]] of [
                ['a.jsonb.json', 'a.jsonb', '', ''],
                ['a.json.json', 'a.json', '', ''],
                [`long ║ ma.json_1day${dl}12${dl}31.25%.json`, 'long ║ ma.json_1day', '12', '31.25%'],
                [`long ║ ma.json ║ rsi${dl}12${dl}-3%.json`, 'long ║ ma.json ║ rsi', '12', '-3%'],
                [`a.json${dl}7`, 'a.json', '7', ''], //尾端無.json者原樣
                ['a.json.txt', 'a.json.txt', '', ''],
                ['a.jsonx', 'a.jsonx', '', ''],
                ['axjson', 'axjson', '', ''], //點為字面
            ].entries()) {
                let fd = buildFd(`multi-${i}`)
                fs.writeFileSync(path.resolve(fd, fn), '{}', 'utf8')
                let ss = readStrategies(fd)
                assert.strictEqual(ss.length, 1, fn)
                assert.deepStrictEqual([ss[0].name, ss[0].tid, ss[0].levelNumTrade, ss[0].rEquivalentCumuProfitOrLossFinalNormYear, ss[0].tkid], [fn, tid, lv, rEq, `${tid}:${lv}`], fn)
                assert.strictEqual(ss[0].mode, tid.split(cont.dlmSeps)[0], fn)
                assert.deepStrictEqual(ss[0].ps, tid.split(cont.dlmSeps).slice(1), fn)
            }
        })

        it('主檔名剔除.json後為空字串者被略過', function() {
            let fd = buildFd('emptyname')
            writeStrategyNew(fd, ['aa'], 30, '10%')
            fs.writeFileSync(path.resolve(fd, '.json'), '{}', 'utf8')

            let ss = readStrategies(fd)
            assert.strictEqual(ss.length, 1)
            assert.notStrictEqual(ss[0].tid, '')
        })

    })

    describe('列舉範圍', function() {

        it('僅列第1層, 子資料夾與其內檔案皆不列入', function() {
            let fd = buildFd('nested')
            writeStrategyNew(fd, ['aa'], 30, '10%')
            let fdSub = path.resolve(fd, 'sub')
            fs.mkdirSync(fdSub, { recursive: true })
            writeStrategyNew(fdSub, ['bb'], 30, '10%')

            let ss = readStrategies(fd)
            assert.strictEqual(ss.length, 1)
            assert.deepStrictEqual(ss[0].ps, ['aa'])
        })

        it('空資料夾回傳空陣列', function() {
            let fd = buildFd('empty')
            assert.deepStrictEqual(readStrategies(fd), [])
        })

        it('僅含子資料夾而無檔案時回傳空陣列', function() {
            let fd = buildFd('onlysub')
            fs.mkdirSync(path.resolve(fd, 'sub'), { recursive: true })
            assert.deepStrictEqual(readStrategies(fd), [])
        })

        it('資料夾不存在時回傳空陣列', function() {
            assert.deepStrictEqual(readStrategies(path.resolve(fdTmp, 'not-exist-folder')), [])
        })

        it('fd非有效字串時回傳空陣列', function() {
            assert.deepStrictEqual(readStrategies(''), [])
            assert.deepStrictEqual(readStrategies(null), [])
            assert.deepStrictEqual(readStrategies(123), [])
        })

    })

    describe('讀取內容', function() {

        it('預設不讀取內容, 無data欄位', function() {
            let fd = buildFd('nodata')
            writeStrategyNew(fd, ['aa'], 30, '10%', { fitness: 1.5 })

            let ss = readStrategies(fd)
            assert.strictEqual(ss[0].data, undefined)
        })

        it('opt.readContent為true時以data提供檔案內容(新格式)', function() {
            let fd = buildFd('data-new')
            let { content } = writeStrategyNew(fd, ['aa'], 30, '10%', { fitness: 1.5 })

            let ss = readStrategies(fd, { readContent: true })
            assert.deepStrictEqual(ss[0].data, content)
        })

        it('opt.readContent為true時以data提供檔案內容(舊格式)', function() {
            let fd = buildFd('data-legacy')
            let content = { tid: 'x', fitness: 1.5, summary: { numTrade: 30 } }
            writeStrategyLegacy(fd, ['aa'], 30, '10%', content)

            let ss = readStrategies(fd, { readContent: true })
            assert.deepStrictEqual(ss[0].data, content)
        })

        it('舊式檔名內容非合法json時data為null', function() {
            let fd = buildFd('badjson')
            fs.writeFileSync(path.resolve(fd, 'bad.json'), 'not-a-json', 'utf8')

            let ss = readStrategies(fd, { readContent: true })
            assert.strictEqual(ss[0].data, null)
        })

    })

    //規格: 讀不到不等於沒有(WS-RS-01、WS-RS-02): 策略庫讀不到時不得回空陣列或少列, 否則以清單重建他處策略者會把少掉之部分一併覆寫掉
    describe('讀不到時throw, 不當成沒有(WS-RS-01、WS-RS-02、WS-RS-04)', function() {

        let MSG = 'failed to read the strategy folder'
        let CODES = ['EPERM', 'EBUSY', 'EMFILE']

        //snap, 資料夾內各檔之內容
        let snap = (fd) => fs.readdirSync(fd).sort().map((v) => [v, fs.readFileSync(path.resolve(fd, v), 'utf8')])

        //quiet, 執行fn並回傳{ r, logs }, 期間之console.log收集而不輸出
        let quiet = (fn) => {
            let log0 = console.log
            let logs = []
            console.log = (...m) => logs.push(m.join(' '))
            try {
                return { r: fn(), logs }
            }
            finally {
                console.log = log0
            }
        }

        //buildTwo, 含2個雜湊檔名策略之資料夾, 回傳{ fd, fp }, fp為其中之一
        let buildTwo = (name) => {
            let fd = buildFd(name)
            let { fn } = writeStrategyNew(fd, ['aa'], 30, '10%')
            writeStrategyNew(fd, ['bb'], 30, '20%')
            return { fd, fp: path.resolve(fd, fn) }
        }

        for (let code of CODES) {

            it(`fd之狀態持續讀不到(${code})時throw固定訊息與code, 不回空陣列; 恢復後讀出全部策略`, async function() {
                let { fd } = buildTwo(`unread-fd-${code}`)
                let before = snap(fd)
                let stL = {}
                let stS = {}
                await withFs({ lstatSync: failAt(fd, code, stL), statSync: failAt(fd, code, stS) }, () => rejectsFixed((async () => quiet(() => readStrategies(fd)).r)(), MSG, code))
                assert.deepStrictEqual([stS.hits, stL.hits], [0, 1]) //本身之狀態先查(不以跟隨連結後是資料夾為前提), 該次讀不到即拒收(只有其一讀不到者見下)
                assert.deepStrictEqual(snap(fd), before)
                assert.strictEqual(readStrategies(fd).length, 2)
            })

            it(`列舉失敗(${code}; 狀態讀得到而無法列舉)時throw固定訊息與code, 不回空陣列; 恢復後讀出全部策略`, async function() {
                let { fd } = buildTwo(`unread-list-${code}`)
                let before = snap(fd)
                for (let opt of [{}, { readContent: true }, { fromContent: 'filename' }]) {
                    let st = {}
                    await withFs({ readdirSync: failAt(fd, code, st) }, () => rejectsFixed((async () => quiet(() => readStrategies(fd, opt)).r)(), MSG, code, JSON.stringify(opt)))
                    assert.strictEqual(st.hits, 1, JSON.stringify(opt))
                }
                assert.deepStrictEqual(snap(fd), before)
                assert.strictEqual(readStrategies(fd).length, 2)
            })

            it(`策略檔內容讀不到(${code})時throw固定訊息與code, 不略過該檔; 恢復後讀出全部策略`, async function() {
                let { fd, fp } = buildTwo(`unread-file-${code}`)
                let before = snap(fd)
                for (let opt of [{}, { fromContent: 'content' }, { readContent: true }, { fromContent: 'filename', readContent: true }]) {
                    let st = {}
                    await withFs({ readFileSync: failAt(fp, code, st) }, () => rejectsFixed((async () => readStrategies(fd, opt))(), MSG, code, JSON.stringify(opt)))
                    assert.strictEqual(st.hits, 1, JSON.stringify(opt))
                }
                assert.deepStrictEqual(snap(fd), before)
                assert.strictEqual(readStrategies(fd).length, 2)
                assert.ok(readStrategies(fd, { readContent: true }).every((v) => v.data !== null))
            })

        }

        it('fd之狀態於任一次取得失敗時皆throw, 不回空陣列亦不少列', async function() {
            let { fd } = buildTwo('unread-nth')

            //n0, 正常時對fd取狀態(lstat)之次數
            let st = {}
            await withFs({ lstatSync: failAt(fd, 'EPERM', st, []) }, () => readStrategies(fd))
            let n0 = st.calls
            assert.ok(n0 >= 2, `${n0}`)

            //第1次為連結檢測, 第2次為本函數自己之判定(皆帶錯誤碼), 其後為wsemi之列舉(其狀態檢查只回固定字串時無錯誤碼); 皆為本函數之固定訊息
            for (let i = 1; i <= n0; i++) {
                let err = null
                await withFs({ lstatSync: failAt(fd, 'EPERM', st, [i]) }, () => quiet(() => readStrategies(fd)))
                    .catch((e) => {
                        err = e
                    })
                assert.strictEqual(st.hits, 1, `${i}`)
                assert.ok(err instanceof Error, `第${i}次: 應throw`)
                assert.ok(!err.message.includes(path.basename(fd)), `第${i}次: 訊息不帶路徑`)
                assert.strictEqual(err.message, MSG, `第${i}次`)
                assert.ok((i <= 2 ? ['EPERM'] : [undefined, 'EPERM']).includes(err.code), `第${i}次: code=${err.code}`)
            }
        })

        it('只有策略夾本身之狀態讀不到(跟進連結者讀得到)時throw固定訊息與code, 不報為連結; 確為連結而本身之狀態讀不到者亦同', async function() {
            let { fd } = buildTwo('unread-self')
            let link = path.resolve(fdTmp, 'unread-self-link')
            fs.symlinkSync(fd, link, 'junction')
            try {
                for (let p of [fd, link]) {
                    for (let code of [...CODES, 'EACCES']) {
                        let st = {}
                        await withFs({ lstatSync: failAt(p, code, st) }, () => rejectsFixed((async () => quiet(() => readStrategies(p)).r)(), MSG, code, code))
                        assert.ok(st.hits > 0)
                    }
                }
                assert.throws(() => readStrategies(link), { message: 'invalid fd: must not be a link to a folder' })
            }
            finally {
                fs.rmdirSync(link)
            }
            assert.strictEqual(readStrategies(fd).length, 2)
        })

        it('fd為連結而所指之狀態讀不到時throw, 不當成懸空連結而回空陣列', async function() {
            let { fd } = buildTwo('unread-link-real')
            let link = path.resolve(fdTmp, 'unread-link')
            fs.symlinkSync(fd, link, 'junction')
            try {
                let st = {}
                await withFs({ statSync: failAt(link, 'EPERM', st) }, () => rejectsFixed((async () => quiet(() => readStrategies(link)).r)(), MSG, 'EPERM'))
                assert.ok(st.hits > 0)

                //只有連結檢測之該次讀不到: 同樣以讀不到之訊息拒收(不當成不是資料夾而往下走)
                await withFs({ statSync: failAt(link, 'EPERM', st, [1]) }, () => rejectsFixed((async () => quiet(() => readStrategies(link)).r)(), MSG, 'EPERM'))
                assert.strictEqual(st.hits, 1)

                //首次查時所指不存在(懸空)而其後可讀: 依連結拒收, 不回空陣列
                await withFs({ statSync: failAt(link, 'ENOENT', st, [1]) }, () => rejectsFixed((async () => quiet(() => readStrategies(link)).r)(), 'invalid fd: must not be a link to a folder', undefined))
            }
            finally {
                fs.rmdirSync(link)
            }
            assert.strictEqual(readStrategies(fd).length, 2)
        })

        it('fd為懸空連結而第2次查所指時才讀不到者亦throw, 不回空陣列', async function() {
            let gone = path.resolve(fdTmp, 'unread-2nd-target')
            let link = path.resolve(fdTmp, 'unread-2nd-link')
            fs.mkdirSync(gone)
            fs.symlinkSync(gone, link, 'junction')
            fs.rmdirSync(gone)
            try {
                for (let code of CODES) {
                    let st = {}
                    await withFs({ statSync: failAt(link, code, st, [2]) }, () => rejectsFixed((async () => quiet(() => readStrategies(link)).r)(), MSG, code, code))
                    assert.deepStrictEqual([st.calls, st.hits], [2, 1], code)
                }
                assert.deepStrictEqual(quiet(() => readStrategies(link)).r, [])
            }
            finally {
                fs.rmdirSync(link)
            }
        })

        it('失敗而系統未提供錯誤碼(取狀態、讀策略檔)時同樣throw固定訊息, err不含code欄', async function() {
            let { fd, fp } = buildTwo('unread-nocode')
            let noCode = (target) => (orig) => (p, ...args) => {
                if (typeof p === 'string' && path.resolve(p) === target) {
                    throw new Error(`x '${p}'`)
                }
                return orig(p, ...args)
            }
            for (let patches of [{ lstatSync: noCode(fd) }, { statSync: noCode(fd) }, { readFileSync: noCode(fp) }]) {
                let tag = Object.keys(patches)[0]
                let err = null
                await withFs(patches, async () => quiet(() => readStrategies(fd))).catch((e) => {
                    err = e
                })
                assert.ok(err instanceof Error, tag)
                assert.strictEqual(err.message, MSG, tag)
                assert.strictEqual('code' in err, false, tag)
            }

            //只有列舉端自己之判定(第2次取本身之狀態)失敗者亦同
            let k = 0
            let second = (orig) => (p, ...args) => {
                if (typeof p === 'string' && path.resolve(p) === fd) {
                    k++
                    if (k === 2) {
                        throw new Error(`x '${p}'`)
                    }
                }
                return orig(p, ...args)
            }
            await assert.rejects(withFs({ lstatSync: second }, async () => quiet(() => readStrategies(fd))), (err) => err.message === MSG && !('code' in err))
            assert.strictEqual(k, 2)
        })

        it('取狀態得代表不存在或不可能存在之錯誤碼(ENOENT、ENOTDIR、ELOOP、ENAMETOOLONG)者視為不存在: 印出並回空陣列, 不當成讀不到', async function() {
            let { fd } = buildTwo('absent-codes')
            for (let code of ['ENOENT', 'ENOTDIR', 'ELOOP', 'ENAMETOOLONG']) {
                let stL = {}
                let stS = {}
                let out = await withFs({ lstatSync: failAt(fd, code, stL), statSync: failAt(fd, code, stS) }, () => quiet(() => readStrategies(fd)))
                assert.deepStrictEqual(out, { r: [], logs: [`invalid fd[${fd}]`] }, code)
                assert.ok(stL.hits > 0 && stS.hits > 0, code)
            }
            assert.strictEqual(readStrategies(fd).length, 2)
        })

        it('無效之fd不論型別皆印出並回空陣列, 不因無法轉為文字而拋錯', function() {
            let bad = {
                toString: () => {
                    throw new Error('no text')
                },
            }
            let { proxy, revoke } = Proxy.revocable({}, {})
            revoke()
            for (let [fd, text] of [
                [Symbol('x'), 'Symbol(x)'],
                [Object.create(null), 'object'],
                [bad, 'object'],
                [proxy, 'object'],
                [undefined, 'undefined'],
                [10n, '10'],
                [true, 'true'],
                [{}, '[object Object]'],
                [['a', 'b'], 'a,b'],
            ]) {
                assert.deepStrictEqual(quiet(() => readStrategies(fd)), { r: [], logs: [`invalid fd[${text}]`] }, text)
            }
        })

        it('策略檔被他行程獨占(Windows)時throw而code為EBUSY, 釋放後讀出全部策略', async function() {
            if (process.platform !== 'win32') {
                this.skip()
            }
            let { fd, fp } = buildTwo('unread-hold')
            let release = await holdFile(fp, 'exclusive')
            try {
                await rejectsFixed((async () => readStrategies(fd))(), MSG, 'EBUSY')
            }
            finally {
                await release()
            }
            assert.strictEqual(readStrategies(fd).length, 2)
        })

        it('判定為資料夾之後、列舉之前該夾被移除時throw固定訊息, 不拋出wsemi之訊息', async function() {
            let { fd } = buildTwo('unread-gone-fd')
            let fdMoved = `${fd}-moved`
            let k = 0

            //fd之第3次lstat(列舉前之檢查)之前移走該夾
            let move = (orig) => (p, ...args) => {
                if (typeof p === 'string' && path.resolve(p) === fd) {
                    k++
                    if (k === 3) {
                        fs.renameSync(fd, fdMoved)
                    }
                }
                return orig(p, ...args)
            }
            await withFs({ lstatSync: move }, () => rejectsFixed((async () => quiet(() => readStrategies(fd)).r)(), MSG, [undefined, 'ENOENT']))
            assert.ok(k >= 3, `${k}`)
            fs.renameSync(fdMoved, fd)
            assert.strictEqual(readStrategies(fd).length, 2)
        })

        it('不讀內容之列舉(檔名反解且未給readContent)不受策略檔讀不到影響', async function() {
            let fd = buildFd('unread-filename')
            let { fn } = writeStrategyLegacy(fd, ['aa'], 30, '10%')
            let st = {}
            let ss = await withFs({ readFileSync: failAt(path.resolve(fd, fn), 'EPERM', st) }, () => readStrategies(fd))
            assert.strictEqual(ss.length, 1)
            assert.strictEqual(st.calls, 0)
        })

        it('對照: 列舉後策略檔已被刪除(ENOENT)者同改前: 讀內容解析者略過, 只取data者data為null', async function() {
            let { fd, fp } = buildTwo('gone-file')
            let gone = (orig) => (p, ...args) => {
                if (typeof p === 'string' && path.resolve(p) === fp) {
                    throw sysErr('ENOENT', p)
                }
                return orig(p, ...args)
            }
            let ss = await withFs({ readFileSync: gone }, () => readStrategies(fd))
            assert.strictEqual(ss.length, 1)
            assert.deepStrictEqual(ss[0].ps, ['bb'])
            let sd = await withFs({ readFileSync: gone }, () => readStrategies(fd, { fromContent: 'filename', readContent: true }))
            assert.strictEqual(sd.length, 2)
            assert.strictEqual(sd.filter((v) => v.data === null).length, 1)
        })

        it('對照: 不存在、過長、檔案、懸空連結、含NUL與非字串之fd同改前: 印出並回空陣列', function() {
            let fp = path.resolve(fdTmp, 'a-file')
            fs.writeFileSync(fp, 'x', 'utf8')
            let gone = path.resolve(fdTmp, 'gone-target')
            let link = path.resolve(fdTmp, 'gone-link')
            fs.mkdirSync(gone)
            fs.symlinkSync(gone, link, 'junction')
            fs.rmdirSync(gone)
            try {
                //long, 逾作業系統之路徑長度上限, 取狀態得ENAMETOOLONG(不可能存在, 非讀不到)
                let long = path.join(fdTmp, ...Array(200).fill('b'.repeat(200)))
                assert.throws(() => fs.lstatSync(long), { code: 'ENAMETOOLONG' })
                for (let fd of [path.resolve(fdTmp, 'no-such'), long, fp, path.resolve(fp, 'sub'), link, 'a\0b', '', null, 123]) {
                    let { r, logs } = quiet(() => readStrategies(fd))
                    assert.deepStrictEqual(r, [])
                    assert.deepStrictEqual(logs, [`invalid fd[${fd}]`])
                }
            }
            finally {
                fs.rmdirSync(link)
            }
        })

    })

})
