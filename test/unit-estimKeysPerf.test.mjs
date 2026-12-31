import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'
import * as nodeModule from 'module'
import { fileURLToPath } from 'url'
import dataProvide from 'w-data-tdprovide'
import ott from 'w-trade-backtest/src/ott.mjs'
import estimKeys from '../src/estimKeys.mjs'
import estimFinder from '../src/estimFinder.mjs'
import readStrategies from '../src/readStrategies.mjs'
import calcFitness from '../src/calcFitness.mjs'
import calcLevelNumTrade from '../src/calcLevelNumTrade.mjs'
import genStrategyFileName from '../src/genStrategyFileName.mjs'
import { buildFdTmp, buildFdData, name, symbol, interval } from './unit-setup.mjs'
import { withFs, isUnder } from './tools/strategyFs.mjs'


//規格來源: sgud/rule/rulebook.md 之 WS-PF-01 ~ WS-PF-06 與 src/estimKeys.mjs 之 JSDoc
//  WS-PF-01、02: 同一次呼叫內以設計變數組之精確值記憶評估結果; 重複之組未達門檻者, 或達門檻而本次已知其策略檔之等效年化不低於其值者, 直接回傳評估核心之適應值(不再評估、不讀寫檔、日誌照記), 其餘照常評估
//  WS-PF-03: 覆寫前之比較, 本次已讀過(身分與口徑皆同)或寫過同檔名之策略且所知之值不低於新值時, 不再讀檔即判為不覆寫
//  WS-PF-04: solve.timeSolved於要寫檔時才以ott()取得; WS-PF-05: useShowLog之日誌摘要只在其為true時組成
//  WS-PF-06: opt.provideData(預建之序列提供者)之使用與檢測
//sgud/rule/rulebook_file.md 之 WS-FW-10: 有存檔前重跑者, 是否寫入以重跑之摘要判(三門檻與優劣比較), 重跑之前之預查用評估核心之成績
//  WS-FW-11: 寫入策略檔之摘要與判斷是否寫入所用者同源: 摘要先序列化一次, 其後之衍生欄位、檔名、三門檻、優劣比較與本次已知之值皆取讀回之內容


let fdTmp = buildFdTmp('estimKeysPerf')


//canHook, module.register(子行程之模組解析鉤子)需Node >= 20.6(或18.19)
let canHook = typeof nodeModule.register === 'function'


//runSeq, 子行程(test/tools/evalSeqRun.mjs)掛上解析鉤子(替身最佳化函數依序評估指定之設計變數組)後執行各情境, 回傳其最後一行之JSON
let runSeq = () => {
    let fdTools = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'tools')
    let r = spawnSync(process.execPath, [path.resolve(fdTools, 'evalSeqRun.mjs'), path.resolve(fdTmp, 'seq')], { encoding: 'utf8', windowsHide: true, timeout: 150000 })
    let ls = String(r.stdout || '').trim().split('\n')
    try {
        return JSON.parse(ls[ls.length - 1])
    }
    catch (err) {
        throw new Error(`evalSeqRun 輸出非預期: status ${r.status}; ${String(r.stderr || '').slice(0, 500)}`)
    }
}


//mulberry32, 固定亂數(交給最佳化函數之opt.random, 同設定之求解序列即相同)
let mulberry32 = (a) => () => {
    a |= 0
    a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
}


//MSG_PD, opt.provideData無效之固定訊息
let MSG_PD = 'invalid opt.provideData: must be an object whose buildGetTimeSeriesByTimeRange returns a function'


//optQuick, 三門檻放寬且縮小求解量
let optQuick = {
    thsTp: [3],
    thsSl: [2],
    thNumTrade: 1,
    thRWin: 0,
    thREquivalentCumuProfitOrLossFinalNormYear: -1e9,
    Np: 8,
    NContiguous: 5,
    UseRepeat: false,
    UseImmigration: false,
}


//filesOf, 策略夾內各策略檔之內容(去掉寫檔與回測當下之時刻solve.timeSolved、summary.timeTest), 依檔名排序
let filesOf = (fd) => {
    return readStrategies(fd, { readContent: true })
        .map((s) => {
            let c = JSON.parse(JSON.stringify(s.data))
            delete c.solve.timeSolved
            if (c.summary) {
                delete c.summary.timeTest
            }
            return [s.name, c]
        })
        .sort((a, b) => (a[0] < b[0] ? -1 : (a[0] > b[0] ? 1 : 0)))
}


//countReads, 執行fn期間讀取fds(資料夾陣列)任一者之下之檔(readFileSync)之次數
let countReads = async (fds, fn) => {
    let n = 0
    let r = await withFs({
        readFileSync: (orig) => function (p, ...args) {
            if (fds.some((fd) => isUnder(p, fd))) {
                n++
            }
            return orig.call(this, p, ...args)
        },
    }, fn)
    return { n, r }
}


describe('estimKeys 求解之效能(WS-PF)', function() {

    after(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
    })

    describe('替身最佳化函數依序評估指定之設計變數組(子行程以模組解析鉤子替換; 各情境另以類陣列物件送入同一序列作「每次皆評估」之對照)', function() {

        let o = null

        before(function() {
            this.timeout(180000)
            if (canHook) {
                o = runSeq()
            }
        })

        beforeEach(function() {
            if (!canHook) {
                console.log('略過: module.register需Node >= 20.6(或18.19)')
                this.skip()
            }
        })

        it('前提: 鉤子生效(替身最佳化函數)', function() {
            assert.strictEqual(o.hook, 'stub')
        })

        it('WS-PF-02 重複而未達門檻者: 評估核心每組只呼叫一次, 各次回傳值與每次皆評估者相同', function() {
            //序列A,B,A,A,B,C,A(勝率皆低於thRWin 0.5): 相異3組
            let { memo, each } = o.s1
            assert.strictEqual(memo.r, 'resolved')
            assert.strictEqual(new Set(memo.outs).size, 3, `鑑別前提: 三組之適應值相異 ${memo.outs}`)
            assert.strictEqual(each.core, 7, '對照: 類陣列物件每次皆評估')
            assert.strictEqual(memo.core, 3, '每組只評估一次')
            assert.deepStrictEqual(memo.outs, each.outs, '各次回傳值')
            assert.strictEqual(memo.write, 0)
            assert.strictEqual(memo.read, 0)
        })

        it('WS-PF-02 重複而達門檻且已知不覆寫者: 不再評估、不讀寫策略檔, 日誌照記(序號為該次評估之序號), 回傳值、日誌與策略檔皆與每次皆評估者相同', function() {
            //序列A(20%),B(10%),A,C(勝率40%未達),B,A: A先寫入, B不覆寫
            let { memo, each } = o.s2
            assert.strictEqual(each.core, 6, '對照: 每次皆評估')
            assert.strictEqual(memo.core, 3, '相異3組各評估一次')
            assert.deepStrictEqual(memo.outs, each.outs, '各次回傳值')
            assert.deepStrictEqual(memo.logs, each.logs, '日誌(含序號與摘要)')
            assert.deepStrictEqual(memo.files, each.files, '策略檔')
            assert.strictEqual(memo.write, 1, '只有首次之A寫檔')
            assert.strictEqual(memo.read, 1, '只有首次之A讀檔(無舊檔), 其後已知不覆寫')
            //可用參數組之日誌: 第1、2、3、5、6次評估(第4次之C未達門檻)
            let ns = memo.logs.map((l) => JSON.parse(l)).filter((a) => a[1] === '可用參數組').map((a) => a[0])
            assert.deepStrictEqual(ns, [1, 2, 3, 5, 6])
        })

        it('WS-PF-02 重複而此檔之值低於評估核心之值(存檔前重跑較差而未寫)者照常評估, 含存檔前重跑, 與每次皆評估者相同', function() {
            //既有28%; 序列A(核心30%、重跑25%: 較既有差而不寫), A(核心仍高於28%: 照常評估與重跑), B(核心27%: 不高於28%, 不重跑)
            let { memo, each } = o.s3
            assert.strictEqual(memo.r, 'resolved')
            for (let [k, v] of [['core', 3], ['save', 2], ['write', 0]]) {
                assert.strictEqual(each[k], v, `對照 ${k}`)
                assert.strictEqual(memo[k], v, k)
            }
            assert.deepStrictEqual(memo.outs, each.outs)
            assert.deepStrictEqual(memo.files, each.files)
            assert.deepStrictEqual(Object.values(memo.files).map((c) => c.summary.rEquivalentCumuProfitOrLossFinalNormYear), ['28.00%'], '既有較佳者不變')
        })

        it('WS-PF-03 下界取寫入之值(存檔前重跑者), 不取評估核心之值, 與每次皆評估者相同', function() {
            //既有28%; 序列A(核心30%、重跑29%: 寫入29%), B(核心29.5%高於29%而重跑, 重跑27%不寫), C(核心28.5%不高於29%, 不重跑), A(核心30%仍高於29%, 重跑29%不較佳而不寫)
            let { memo, each } = o.s3b
            assert.strictEqual(memo.r, 'resolved')
            for (let [k, v] of [['core', 4], ['save', 3], ['write', 1]]) {
                assert.strictEqual(each[k], v, `對照 ${k}`)
                assert.strictEqual(memo[k], v, k)
            }
            assert.deepStrictEqual(memo.outs, each.outs)
            assert.deepStrictEqual(memo.files, each.files)
            assert.deepStrictEqual(Object.values(memo.files).map((c) => c.summary.rEquivalentCumuProfitOrLossFinalNormYear), ['29.00%'])
        })

        it('WS-FW-10 重跑之等效年化不高於既有策略者不寫(評估核心雖較佳), 既有策略檔不變, 不印覆寫之日誌', function() {
            //既有25%, 核心30%; 同級距與跨級距(核心級距12、重跑級距11), 重跑20%(較差)與25%(同值)
            for (let [tag, lv] of [['worse', 12], ['equal', 12], ['lvWorse', 11], ['lvEqual', 11]]) {
                let r = o.rr[tag]
                assert.strictEqual(r.r, 'resolved', tag)
                assert.strictEqual(r.save, 1, `${tag} 鑑別前提: 有重跑`)
                assert.strictEqual(r.write, 0, tag)
                assert.deepStrictEqual(r.files, [[lv, '25.00%']], tag)
                assert.deepStrictEqual(r.logs, [], `${tag} 未覆寫即不印`)
            }
        })

        it('WS-FW-10 重跑之等效年化高於既有策略者以重跑之內容覆寫, 日誌之新舊值為重跑與既有者且只印一次', function() {
            //既有25%, 核心30%; 重跑28%、40%與30%(與核心同值)
            for (let [tag, lv, eq, log] of [['better', 12, '28.00%', '0.28 > 0.25'], ['higher', 12, '40.00%', '0.4 > 0.25'], ['same', 12, '30.00%', '0.3 > 0.25'], ['lvBetter', 11, '28.00%', '0.28 > 0.25']]) {
                let r = o.rr[tag]
                assert.strictEqual(r.save, 1, tag)
                assert.strictEqual(r.write, 1, tag)
                assert.deepStrictEqual(r.files, [[lv, eq]], tag)
                assert.deepStrictEqual(r.logs, [['覆寫較差策略...', log]], tag)
            }
            //重跑換級距而新檔名無既有檔: 直接寫入
            assert.deepStrictEqual([o.rr.lvNone.write, o.rr.lvNone.files, o.rr.lvNone.logs], [1, [[11, '28.00%']], []])
        })

        it('WS-FW-10 重跑之前之預查用評估核心之成績: 不高於既有策略者不重跑(不論重跑結果為何)', function() {
            //既有25%, 核心24%, 重跑若執行為40%
            let r = o.rr.skip
            assert.deepStrictEqual([r.core, r.save, r.write, r.files], [1, 0, 0, [[12, '25.00%']]])
        })

        it('WS-FW-10 重跑未達任一入庫門檻者不寫(評估核心皆達), 恰等於門檻者寫入', function() {
            //門檻: 交易次數5、勝率0.5、等效年化0.15; 重跑之交易次數4、勝率49%、等效年化14%各一案
            for (let tag of ['thNum', 'thWin', 'thEq']) {
                let r = o.rr[tag]
                assert.deepStrictEqual([r.r, r.save, r.write, r.files], ['resolved', 1, 0, []], tag)
            }
            assert.deepStrictEqual([o.rr.thAt.write, o.rr.thAt.files], [1, [[calcLevelNumTrade(5), '15.00%']]], '恰等於三門檻')
            //跨級距(重跑28%、勝率49%)且較新檔名之既有策略(10%)佳: 未達門檻仍不寫
            assert.deepStrictEqual([o.rr.thLv.save, o.rr.thLv.write, o.rr.thLv.files, o.rr.thLv.logs], [1, 0, [[11, '10.00%']], []])
        })

        it('WS-FW-10 重跑之成績無法解讀(空字串、非數字、非字串)者解讀為0(同評估核心): 未達門檻即不寫, 門檻不設限者亦不覆寫較佳之既有策略', function() {
            for (let tag of ['eqEmpty', 'eqText', 'eqNum', 'winEmpty']) {
                let r = o.rr[tag]
                assert.deepStrictEqual([r.r, r.save, r.write, r.files], ['resolved', 1, 0, []], tag)
            }
            assert.deepStrictEqual([o.rr.eqEmptyLoose.save, o.rr.eqEmptyLoose.write, o.rr.eqEmptyLoose.files], [1, 0, [[12, '25.00%']]], '等效年化門檻-1, 既有25%')
        })

        it('WS-FW-10 重跑期間他寫入者寫入之策略較重跑者佳時不覆寫(雖低於評估核心之值)', function() {
            //既有25%, 核心30%, 重跑期間換為29%, 重跑28%
            let r = o.rr.other
            assert.deepStrictEqual([r.save, r.write, r.files, r.logs], [1, 0, [[12, '29.00%']], []])
        })

        it('WS-FW-10 既有檔之口徑不同(以本次口徑覆寫而不比優劣)者, 重跑仍須達門檻才覆寫, 警告只於覆寫時印一次', function() {
            assert.deepStrictEqual(o.rr.spanFail, { write: 0, nWarn: 0, files: [['90.00%', true]] })
            assert.deepStrictEqual(o.rr.spanPass, { write: 1, nWarn: 1, files: [['16.00%', false]] })
        })

        it('WS-PF-02 重複而原檔名之值未知(存檔前重跑換檔名且新檔名已有較佳者, 未寫)者照常評估, 與每次皆評估者相同', function() {
            let { memo, each } = o.s4
            for (let [k, v] of [['core', 2], ['save', 2], ['write', 0]]) {
                assert.strictEqual(each[k], v, `對照 ${k}`)
                assert.strictEqual(memo[k], v, k)
            }
            assert.deepStrictEqual(memo.outs, each.outs)
            assert.deepStrictEqual(memo.files, each.files)
            assert.deepStrictEqual(Object.values(memo.files).map((c) => c.summary.rEquivalentCumuProfitOrLossFinalNormYear), ['50.00%'], '既有者不變')
        })

        it('WS-PF-02 首次(存檔前重跑)與重複者皆回傳評估核心之適應值(不是存檔前重跑之適應值), 與每次皆評估者相同', function() {
            //A之核心勝率60%、重跑70%(等效年化同為20%, 同檔名): 首次寫檔, 檔內為重跑之適應值, 回傳核心之適應值; 重複者不覆寫, 回傳同值
            let { memo, each } = o.s7
            for (let r of [memo, each]) {
                let fs = Object.values(r.files).map((c) => c.fitness)
                assert.strictEqual(fs.length, 1)
                assert.notStrictEqual(fs[0], r.outs[0], '鑑別前提: 檔內(重跑)與回傳(核心)之適應值不同')
                assert.strictEqual(r.outs[0], r.outs[1], '同一設計變數組恆得同一適應值')
            }
            assert.deepStrictEqual(memo.outs, each.outs)
            assert.strictEqual(memo.core, 1)
            assert.strictEqual(each.core, 2)
            assert.strictEqual(memo.save, 1)
            assert.strictEqual(each.save, 1)
        })

        it('WS-PF-01 記憶只在同一次呼叫內(同一策略夾連續兩次呼叫, 各自評估一次)', function() {
            assert.deepStrictEqual(o.s5.map((r) => r.core), [1, 1])
            assert.deepStrictEqual(o.s5.map((r) => r.outs), [[1.4, 1.4], [1.4, 1.4]])
        })

        it('WS-PF-01 鍵為精確值: 止損之解值-0與0為不同之組', function() {
            //序列[0,…], [-0,…], [0,…]
            assert.strictEqual(o.s6.core, 2)
            assert.deepStrictEqual(o.s6.negs, [false, true])
        })

        it('WS-PF-01 鍵為各元素之精確值依序串接(單射): 各元素字串直接相連相同之兩組仍為不同之組', function() {
            //序列P,Q,P,Q; P=[0.1,0.21,10.1]、Q=[0.1,0.2,110.1]
            let r = o.s9
            assert.strictEqual(r.core, 2)
            assert.notStrictEqual(r.outs[0], r.outs[1], '鑑別前提: 兩組之適應值不同')
            assert.deepStrictEqual(r.outs, [r.outs[0], r.outs[1], r.outs[0], r.outs[1]])
        })

        it('WS-PF-01 只記憶各元素皆為number之陣列: 含非number元素者照常評估(不與數值相同之組混用)', function() {
            //序列A(數值), As, As(A之各元素改為數字字串)
            let r = o.s10
            assert.strictEqual(r.core, 3)
        })

        it('WS-PF-03 既有較佳者(同口徑)讀一次後, 不較佳之新值不再讀檔; 較佳者讀檔並覆寫', function() {
            //既有60%; 序列A 20%(讀檔), B 30%(免讀), C 65%(讀檔、覆寫), D 40%(免讀), E 65%(與已知之值相等, 不較佳, 免讀)
            let r = o.s8a
            assert.strictEqual(r.core, 5)
            assert.strictEqual(r.read, 2)
            assert.strictEqual(r.write, 1)
            assert.deepStrictEqual(Object.values(r.files).map((c) => c.summary.rEquivalentCumuProfitOrLossFinalNormYear), ['65.00%'])
        })

        it('WS-PF-03 既有檔之時間口徑不同者照舊覆寫(不記其值為下界), 其後依本次寫入之值比較', function() {
            //既有span 90%; 序列A 20%(讀檔、口徑不同而覆寫), B 10%(依本次寫入之20%, 免讀)
            let r = o.s8b
            assert.strictEqual(r.read, 1)
            assert.strictEqual(r.write, 1)
            let cs = Object.values(r.files)
            assert.strictEqual(cs.length, 1)
            assert.strictEqual(cs[0].summary.rEquivalentCumuProfitOrLossFinalNormYear, '20.00%')
            assert.ok(!('timeBasis' in cs[0].settings), '以本次口徑覆寫')
        })

        it('WS-PF-03 既有檔之時間口徑不同而本次未寫該檔(存檔前重跑換檔名)者, 其值不作下界: 其後照常讀檔而覆寫', function() {
            //既有span 90%(級距12); 序列A(核心級距12之30%、重跑級距11之33%: 寫級距11), B(級距12之20%: 再讀原檔名、口徑不同而覆寫)
            let r = o.s8e
            assert.strictEqual(r.r, 'resolved')
            assert.strictEqual(r.write, 2)
            assert.strictEqual(r.read, 4, '原檔名讀三次(A之預查、B之預查與寫入前之比較〔WS-FW-09〕)、級距11之檔名讀一次(A寫入前, 無舊檔)')
            let vs = Object.values(r.files).map((c) => [c.levelNumTrade, c.summary.rEquivalentCumuProfitOrLossFinalNormYear, 'timeBasis' in c.settings])
            assert.deepStrictEqual(vs.sort(), [[11, '33.00%', false], [12, '20.00%', false]])
        })

        it('WS-PF-03 本次寫入之值不可解讀者不作下界: 其後照常讀檔而拒寫(E_PARSE)', function() {
            let r = o.s8c
            assert.strictEqual(r.r, 'invalid fdData: must allow reading existing strategy files')
            assert.strictEqual(r.code, 'E_PARSE')
            assert.strictEqual(r.core, 2)
            assert.strictEqual(r.write, 1)
        })

        it('WS-PF-03 摘要帶toJSON者(寫出之值與記憶體內不同): 下界取寫出之值, 較佳者讀檔覆寫', function() {
            //A記憶體內50%而寫出10%; B 20%: 讀得10%而覆寫
            let r = o.s8d
            assert.strictEqual(r.read, 2)
            assert.strictEqual(r.write, 2)
            assert.deepStrictEqual(Object.values(r.files).map((c) => c.summary.rEquivalentCumuProfitOrLossFinalNormYear), ['20.00%'])
        })

        it('WS-FW-11 本次已寫之檔其後之摘要帶toJSON而寫出之值較差(記憶體內較佳)者不覆寫', function() {
            //A 20%寫入; B記憶體內50%而寫出10%: 不覆寫; C 15%: 亦不較20%佳
            let r = o.s8h
            assert.strictEqual(r.r, 'resolved')
            assert.deepStrictEqual(r.written, ['20.00%'])
            assert.deepStrictEqual(Object.values(r.files).map((c) => c.summary.rEquivalentCumuProfitOrLossFinalNormYear), ['20.00%'])
        })

        it('WS-PF-03 本次已記之檔其後寫出之值不可解讀者刪除先前之記錄: 其後照常讀檔而拒寫(E_PARSE)', function() {
            //A -5%寫入; B寫出之summary無該欄(解讀為0, 較-5%佳而覆寫); C -6%: 讀檔而拒寫(沿用A之-5%或記0為下界則誤判不覆寫而照常resolve)
            let r = o.s8i
            assert.deepStrictEqual(r.written, ['-5.00%', null], '鑑別前提: A寫出-5%、B寫出之summary無該欄')
            assert.strictEqual(r.r, 'invalid fdData: must allow reading existing strategy files')
            assert.strictEqual(r.code, 'E_PARSE')
        })

        it('WS-PF-03 下界取寫出之值: 該欄為逐次讀取回不同值之存取器, 其後同檔名者依寫出之值比較', function() {
            //A寫出10%(他次讀取為50%)與寫出50%(他次讀取為10%)各一案; B 20%: 只覆寫寫出10%者
            assert.deepStrictEqual(o.s8j.map((r) => r.r), ['resolved', 'resolved'])
            assert.deepStrictEqual(o.s8j.map((r) => r.written[0]).sort(), ['10.00%', '50.00%'], '鑑別前提: 兩案寫出之值相異')
            for (let r of o.s8j) {
                let first = r.written[0]
                assert.deepStrictEqual(r.written, first === '10.00%' ? ['10.00%', '20.00%'] : ['50.00%'], `A寫出${first}`)
            }
        })

        it('WS-PF-03 寫出之summary不含該欄者(自有但不可列舉)不作下界: 其後照常讀檔而拒寫(E_PARSE)', function() {
            //A記憶體內50%而寫出之summary無該欄; B 20%: 讀檔得無該欄而拒寫
            let r = o.s8g
            assert.strictEqual(r.r, 'invalid fdData: must allow reading existing strategy files')
            assert.strictEqual(r.code, 'E_PARSE')
            assert.strictEqual(r.write, 1)
            assert.strictEqual(r.read, 2, 'B須讀檔')
            assert.deepStrictEqual(Object.values(r.files).map((c) => 'rEquivalentCumuProfitOrLossFinalNormYear' in c.summary), [false], '鑑別前提: 寫出之summary無該欄')
        })

        it('WS-FW-11 摘要之各欄皆為原型之存取器(寫出者無交易次數): 依寫出者判為未達交易次數門檻, 不寫', function() {
            let r = o.s8f
            assert.deepStrictEqual([r.r, r.core, r.write, r.files], ['resolved', 2, 0, {}])
        })

        //soBoth, WS-FW-11之同一情境於兩路徑(rerun: 存檔前重跑回傳該摘要; direct: 無重跑而評估核心回傳該摘要)各斷言一次
        let soBoth = (tag, fn) => {
            for (let p of ['rerun', 'direct']) {
                fn(o.so[tag][p], `${tag} ${p}`)
            }
        }
        let eqs = (r) => r.files.map((c) => c.summary.rEquivalentCumuProfitOrLossFinalNormYear)

        it('WS-FW-11 對照: 摘要之記憶體內容與寫出者相同時照常覆寫較差者', function() {
            soBoth('same', (r, tag) => {
                assert.deepStrictEqual([r.r, r.write, eqs(r), r.logs], ['resolved', 1, ['28.00%'], ['0.28 > 0.25']], tag)
            })
        })

        it('WS-FW-11 與既有策略之比較取寫出之值: 記憶體內較佳而寫出者較差者不覆寫, 記憶體內較差而寫出者較佳者覆寫(日誌之值亦為寫出者)', function() {
            //既有25.003%, 記憶體內25.004%、寫出25.00%
            soBoth('cmpLow', (r, tag) => {
                assert.deepStrictEqual([r.r, r.write, eqs(r), r.logs], ['resolved', 0, ['25.003%'], []], tag)
            })
            //既有28%, 記憶體內26%、寫出40%
            soBoth('cmpHigh', (r, tag) => {
                assert.deepStrictEqual([r.r, r.write, eqs(r), r.logs], ['resolved', 1, ['40.00%'], ['0.4 > 0.28']], tag)
            })
        })

        it('WS-FW-11 入庫三門檻取寫出之值: 記憶體內皆達而寫出者之等效年化、勝率、交易次數任一未達者不寫', function() {
            for (let k of ['thEq', 'thWin', 'thNum']) {
                soBoth(k, (r, tag) => {
                    assert.deepStrictEqual([r.r, r.write, r.files], ['resolved', 0, []], tag)
                })
            }
        })

        it('WS-FW-11 檔名、交易次數、級距、tkid與適應值皆由寫出之摘要而來; 回傳給最佳化函數者仍為評估核心之適應值', function() {
            //記憶體內: 交易30次、28%、勝率60%、期末權益1200; 寫出: 交易10次(級距11)、27%、勝率55%、期末權益900(低於本金)
            let wrote = { numTrade: 10, rWin: '55.00%', uEquityFinal: 900, rEquivalentCumuProfitOrLossFinalNormYear: '27.00%' }
            let lv = calcLevelNumTrade(10)
            soBoth('derive', (r, tag) => {
                assert.strictEqual(r.files.length, 1, tag)
                let f = r.files[0]
                assert.deepStrictEqual(f.summary, wrote, tag)
                assert.strictEqual(f.fn, genStrategyFileName('btc', '4hr', 'long', ['btc_4hr_ma_1day'], {}, wrote), tag)
                assert.deepStrictEqual([f.numTrade, f.levelNumTrade], [10, lv], tag)
                assert.ok(f.tkid.endsWith(`:${lv}`), tag)
                assert.strictEqual(f.fitness, calcFitness({ uIni: 1000 }, wrote), tag)
            })
            let mem = (rEq) => calcFitness({ uIni: 1000 }, { numTrade: 30, rWin: '60.00%', uEquityFinal: 1200, rEquivalentCumuProfitOrLossFinalNormYear: rEq })
            assert.deepStrictEqual(o.so.derive.rerun.outs, [mem('30.00%'), mem('30.00%')])
            assert.deepStrictEqual(o.so.derive.direct.outs, [mem('28.00%'), mem('28.00%')])
        })

        it('WS-FW-11 摘要無法序列化者先於比較即以寫入失敗之訊息拒絕(記憶體內之值較既有差者亦同), 既有策略檔不變', function() {
            soBoth('bigint', (r, tag) => {
                assert.deepStrictEqual([r.r, r.code, r.write, eqs(r)], ['invalid fdData: must allow writing strategy files', null, 0, ['25.00%']], tag)
            })
        })

        it('WS-FW-11 寫出之摘要非物件者不寫: null者拒絕, 字串者視為無各欄而未達門檻', function() {
            soBoth('jsonNull', (r, tag) => {
                assert.notStrictEqual(r.r, 'resolved', tag)
                assert.deepStrictEqual([r.write, r.files], [0, []], tag)
            })
            soBoth('jsonText', (r, tag) => {
                assert.deepStrictEqual([r.r, r.write, r.files], ['resolved', 0, []], tag)
            })
        })

        it('WS-FW-11 存檔前重跑之摘要只於序列化時讀取一次, 其後不再讀: 逐次讀取回不同值者以首次讀得(寫出)之值判斷', function() {
            //既有28%; 首次25%、其後40%: 不寫; 首次40%、其後25%: 覆寫
            assert.deepStrictEqual(o.so.once, [{ nGet: 1, write: 0, eq: ['28.00%'] }, { nGet: 1, write: 1, eq: ['40.00%'] }])
        })

        it('WS-PF-07 opt之各鍵只讀取一次: 傳給最佳化函數之鍵(順序、Symbol鍵)同{ ...opt }且值為讀得者; 不可列舉之鍵不讀不傳, 繼承之鍵照常讀取而不傳', function() {
            let r = o.s11
            assert.deepStrictEqual(r.keysGot, r.keysWant)
            assert.ok(r.keysWant.includes('Symbol(sym11)') && r.keysWant.includes('__proto__'), '鑑別前提: 含Symbol鍵與自有之__proto__鍵')
            assert.strictEqual(r.protoKept, true, '不改傳出物件之原型')
            assert.ok(!r.keysGot.includes('hidden') && !r.keysGot.includes('uIni'))
            assert.deepStrictEqual(r.sameValues.filter(([, same]) => !same), [], '值須為首次讀得者')
            assert.deepStrictEqual(Object.entries(r.nRead).filter(([, n]) => n !== 1), [], '每鍵只讀一次')
            assert.strictEqual(r.nRead.hidden, undefined, '不可列舉之鍵不讀取')
            assert.strictEqual(r.nRead.uIni, 1, '繼承之鍵照常讀取')
            assert.deepStrictEqual(r.uIniOfFile, [700], '繼承之uIni仍生效')
        })

    })

    describe('WS-PF-04 求解時間只在寫檔時取; WS-PF-05 日誌摘要只在useShowLog時組', function() {

        let keys = ['btc_4hr_ma_1day']
        let d = null

        before(function() {
            d = buildFdData(fdTmp, 'pf45', keys, { n: 20 })
        })

        it('WS-PF-04 ott()(取現在)之呼叫次數等於寫入策略檔之次數, 落地之solve.timeSolved為其值', async function() {
            this.timeout(120000)
            let fdData = path.resolve(fdTmp, 'pf45', 'st-ott')
            let nOtt = 0
            let ottFix = (input) => {
                if (input === undefined || input === null) {
                    nOtt++
                    return ott('2031-02-28T23:59:59')
                }
                return ott(input)
            }
            //替身核心: 門檻大於0者交易30次(級距12)、小於0者10次(級距11), 等效年化隨門檻而異(同檔名之較佳者覆寫)
            let core = async ({ strategy }) => {
                let c = strategy.conds[0]
                let th = c.sym === '>' ? c.th : -c.th
                return { summary: { numTrade: th >= 0 ? 30 : 10, rWin: '60.00%', uEquityFinal: 1200, rEquivalentCumuProfitOrLossFinalNormYear: `${(20 + th * 10).toFixed(2)}%` } }
            }
            let nWrite = 0
            let m = await withFs({
                renameSync: (orig) => function (a, b, ...args) {
                    if (isUnder(b, fdData) && String(b).endsWith('.json')) {
                        nWrite++
                    }
                    return orig.call(this, a, b, ...args)
                },
            }, () => estimKeys(ottFix, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, fdData, { ...optQuick, funRunStrategyCustom: core, random: mulberry32(7) }))
            assert.ok(nWrite >= 2, `鑑別前提: 寫檔至少2次(實得${nWrite})`)
            assert.ok(m.stopExecutions > nWrite, `鑑別前提: 評估次數${m.stopExecutions}大於寫檔次數${nWrite}`)
            assert.strictEqual(nOtt, nWrite)
            let ss = readStrategies(fdData, { readContent: true })
            assert.ok(ss.length >= 1)
            ss.forEach((s) => {
                assert.strictEqual(s.data.solve.timeSolved, '2031-02-28T23:59:59')
                assert.strictEqual(Object.keys(s.data.solve).pop(), 'timeSolved', 'timeSolved為solve之末鍵(同既有)')
            })
        })

        it('WS-PF-05 useShowLog非true時不讀摘要中只供日誌之欄位; 為true時照常讀取並記入日誌', async function() {
            this.timeout(120000)
            let fields = ['rSharpe', 'rDrawdownMax', 'rTradeAllMax', 'rCumuProfitOrLossFinal', 'rEquivalentCumuProfitOrLossFinal']
            let nGet = 0
            let core = async () => {
                let s = { numTrade: 30, rWin: '60.00%', uEquityFinal: 1200, rEquivalentCumuProfitOrLossFinalNormYear: '20.00%' }
                for (let f of fields) {
                    Object.defineProperty(s, f, {
                        enumerable: true,
                        get() {
                            nGet++
                            return '1.00%'
                        },
                    })
                }
                return { summary: s }
            }
            //thNumTrade極大使不寫檔(寫檔之序列化會讀全部欄位)
            let run = async (tag, useShowLog) => {
                nGet = 0
                let logs = []
                let logOrig = console.log
                console.log = (...args) => {
                    logs.push(args)
                }
                try {
                    await estimKeys(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, path.resolve(fdTmp, 'pf45', tag), { ...optQuick, thNumTrade: 1e9, funRunStrategyCustom: core, useShowLog })
                }
                finally {
                    console.log = logOrig
                }
                return { nGet, logs }
            }
            let on = await run('st-log-on', true)
            assert.ok(on.nGet > 0, '鑑別前提: useShowLog為true時讀取')
            assert.ok(on.logs.some((a) => a[1] === '更新最佳解' && a[2]['夏普值'] === '' && a[2]['最大回撤率'] === '1.00%'), '日誌摘要照記')
            //useShowLog之判斷同日誌(真值即記, 同既有): 非布林之真值亦組摘要
            let on1 = await run('st-log-on-1', 1)
            assert.ok(on1.logs.some((a) => a[1] === '更新最佳解' && a[2] !== null && a[2]['最大回撤率'] === '1.00%'), 'useShowLog=1')
            for (let v of [false, undefined, null, 0]) {
                let off = await run(`st-log-off-${String(v)}`, v)
                assert.strictEqual(off.nGet, 0, `useShowLog=${String(v)}`)
                assert.strictEqual(off.logs.length, 0)
            }
        })

    })

    describe('WS-PF-06 預建之序列提供者opt.provideData', function() {

        let keys = ['btc_4hr_ma_1day']
        let d = null
        let fdEmptyOhlc = null
        let fdEmptyParam = null
        let fdSeries = null

        before(function() {
            d = buildFdData(fdTmp, 'pd', keys, { n: 20 })
            fdSeries = [d.fdOhlc, d.fdParam]
            fdEmptyOhlc = path.resolve(fdTmp, 'pd-empty', 'ohlc')
            fdEmptyParam = path.resolve(fdTmp, 'pd-empty', 'param')
            fs.mkdirSync(fdEmptyOhlc, { recursive: true })
            fs.mkdirSync(fdEmptyParam, { recursive: true })
        })

        //spyOf, 包住真實提供者之替身(以this取內部之提供者; 記錄建構函數之引數)
        let spyOf = () => {
            return {
                inner: dataProvide(d.fdOhlc, d.fdParam),
                args: [],
                async buildGetTimeSeriesByTimeRange(timeStart, timeEnd) {
                    this.args.push([timeStart, timeEnd])
                    return this.inner.buildGetTimeSeriesByTimeRange(timeStart, timeEnd)
                },
            }
        }

        //call, 官方回測(不給自訂核心)、固定亂數
        let call = (tag, fdOhlc, fdParam, extra = {}) => {
            let fdData = path.resolve(fdTmp, 'pd', tag)
            return estimKeys(ott, name, symbol, interval, fdOhlc, fdParam, d.timeStart, d.timeEnd, 'long', keys, fdData, { ...optQuick, random: mulberry32(11), ...extra })
                .then((m) => ({ m, files: filesOf(fdData) }))
        }

        it('給予時以之取本次時間窗之序列查詢函數(this為提供者), 不再讀fdOhlc、fdParam: 序列夾為空亦與未給而讀真實序列夾者之求解結果與策略檔相同', async function() {
            this.timeout(120000)
            let ref = await call('ref', d.fdOhlc, d.fdParam)
            assert.ok(ref.files.length >= 1, '鑑別前提: 未給者寫出策略檔')
            let pv = spyOf()
            let got = await call('given', fdEmptyOhlc, fdEmptyParam, { provideData: pv })
            assert.deepStrictEqual(pv.args, [[d.timeStart, d.timeEnd]], '建構函數只呼叫一次, 引數為本次之時間窗')
            assert.deepStrictEqual(got.m.bestSolution, ref.m.bestSolution)
            assert.strictEqual(got.m.stopExecutions, ref.m.stopExecutions)
            assert.deepStrictEqual(got.files, ref.files)
        })

        it('同一行程內多次呼叫共用同一提供者: 第2次呼叫不再讀序列檔(未給者每次皆讀)', async function() {
            this.timeout(120000)
            let pv = dataProvide(d.fdOhlc, d.fdParam)
            let r1 = await countReads(fdSeries, () => call('share-1', d.fdOhlc, d.fdParam, { provideData: pv }))
            let r2 = await countReads(fdSeries, () => call('share-2', d.fdOhlc, d.fdParam, { provideData: pv }))
            let r3 = await countReads(fdSeries, () => call('share-3', d.fdOhlc, d.fdParam))
            assert.ok(r1.n > 0, '鑑別前提: 首次讀取')
            assert.ok(r3.n > 0, '鑑別前提: 未給者讀取')
            assert.strictEqual(r2.n, 0, '共用之提供者不再讀檔')
            assert.deepStrictEqual(r2.r.files, r1.r.files)
            assert.deepStrictEqual(r3.r.files, r1.r.files)
        })

        it('null或undefined視為未給(同既有, 以fdOhlc、fdParam自建)', async function() {
            this.timeout(120000)
            let ref = await call('nil-ref', d.fdOhlc, d.fdParam)
            for (let v of [null, undefined]) {
                let got = await call(`nil-${String(v)}`, d.fdOhlc, d.fdParam, { provideData: v })
                assert.deepStrictEqual(got.files, ref.files, String(v))
            }
        })

        it('給予而無效(非物件、無建構函數、讀取拋錯)即reject固定訊息(不含輸入值), 先於建立fdData與載入數據', async function() {
            this.timeout(60000)
            let revoked = Proxy.revocable({}, {})
            revoked.revoke()
            let bads = [
                ['空物件', {}],
                ['建構函數為字串', { buildGetTimeSeriesByTimeRange: 'PROBE_str' }],
                ['建構函數為null', { buildGetTimeSeriesByTimeRange: null }],
                ['建構函數為物件', { buildGetTimeSeriesByTimeRange: { PROBE: 1 } }],
                ['字串', 'PROBE_s'],
                ['空字串', ''],
                ['數字0', 0],
                ['數字1', 1],
                ['NaN', NaN],
                ['true', true],
                ['false', false],
                ['陣列', [() => null]],
                ['陣列(帶建構函數)', Object.assign([], { buildGetTimeSeriesByTimeRange: () => () => null })],
                ['函數', function buildGetTimeSeriesByTimeRange() {}],
                ['函數(帶建構函數)', Object.assign(function () {}, { buildGetTimeSeriesByTimeRange: () => () => null })],
                ['Map', new Map([['buildGetTimeSeriesByTimeRange', () => null]])],
                ['存取器拋錯', {
                    get buildGetTimeSeriesByTimeRange() {
                        throw new Error('PROBE_get')
                    },
                }],
                ['已撤銷之Proxy', revoked.proxy],
                ['get陷阱拋錯', new Proxy({}, {
                    get() {
                        throw new Error('PROBE_trap')
                    },
                })],
            ]
            for (let [tag, v] of bads) {
                let fdData = path.resolve(fdTmp, 'pd', `bad-${bads.findIndex((b) => b[0] === tag)}`)
                let { n, r } = await countReads(fdSeries, async () => {
                    try {
                        await estimKeys(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, fdData, { ...optQuick, provideData: v })
                        return null
                    }
                    catch (err) {
                        return err
                    }
                })
                assert.ok(r !== null, `${tag} 應reject`)
                assert.strictEqual(r.message, MSG_PD, tag)
                assert.ok(!r.message.includes('PROBE'), tag)
                assert.ok(!fs.existsSync(fdData), `${tag} 不建立fdData`)
                assert.strictEqual(n, 0, `${tag} 不讀序列檔`)
            }
            //opt之provideData存取器拋錯同無效
            let optThrow = { ...optQuick }
            Object.defineProperty(optThrow, 'provideData', {
                enumerable: true,
                get() {
                    throw new Error('PROBE_opt')
                },
            })
            let fdData = path.resolve(fdTmp, 'pd', 'bad-opt')
            await assert.rejects(estimKeys(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, fdData, optThrow), (err) => err.message === MSG_PD)
            assert.ok(!fs.existsSync(fdData))
        })

        it('建構函數之回傳(或resolve)非函數者reject同一訊息, 不寫任何策略檔; 建構函數拋錯者原樣上拋', async function() {
            this.timeout(60000)
            let rets = [['null', null], ['undefined', undefined], ['字串', 'PROBE_f'], ['物件', {}], ['數字', 1]]
            for (let [tag, v] of rets) {
                for (let isAsync of [false, true]) {
                    let fdData = path.resolve(fdTmp, 'pd', `ret-${tag}-${isAsync}`)
                    let pv = { buildGetTimeSeriesByTimeRange: isAsync ? async () => v : () => v }
                    await assert.rejects(estimKeys(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, fdData, { ...optQuick, provideData: pv }), (err) => err.message === MSG_PD, `${tag} ${isAsync}`)
                    assert.deepStrictEqual(readStrategies(fdData), [], `${tag} ${isAsync} 不寫策略檔`)
                }
            }
            let errBuild = new Error('PROBE_build')
            let pvThrow = {
                buildGetTimeSeriesByTimeRange: async () => {
                    throw errBuild
                },
            }
            await assert.rejects(estimKeys(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, path.resolve(fdTmp, 'pd', 'ret-throw'), { ...optQuick, provideData: pvThrow }), (err) => err === errBuild)
        })

        it('建構函數於檢測時讀取一次, 其後呼叫者即檢測之值(存取器第2次起回傳非函數亦照常求解, 結果與未給者相同)', async function() {
            this.timeout(120000)
            let ref = await call('once-ref', d.fdOhlc, d.fdParam)
            let inner = dataProvide(d.fdOhlc, d.fdParam)
            let nGet = 0
            let pv = {
                get buildGetTimeSeriesByTimeRange() {
                    nGet++
                    return nGet === 1 ? (timeStart, timeEnd) => inner.buildGetTimeSeriesByTimeRange(timeStart, timeEnd) : 'PROBE_second'
                },
            }
            let got = await call('once', fdEmptyOhlc, fdEmptyParam, { provideData: pv })
            assert.strictEqual(nGet, 1, '建構函數只讀取一次')
            assert.deepStrictEqual(got.m.bestSolution, ref.m.bestSolution)
            assert.deepStrictEqual(got.files, ref.files)
        })

        it('WS-PF-07 opt為存取器者(真實最佳化函數): 每鍵只讀取一次, 求解結果與策略檔同一般物件之opt', async function() {
            this.timeout(120000)
            let ref = await call('get-ref', d.fdOhlc, d.fdParam)
            let nRead = {}
            let pv = dataProvide(d.fdOhlc, d.fdParam)
            let opt = {}
            for (let [k, v] of Object.entries({ ...optQuick, random: mulberry32(11), provideData: pv })) {
                Object.defineProperty(opt, k, {
                    enumerable: true,
                    get() {
                        nRead[k] = (nRead[k] || 0) + 1
                        return nRead[k] === 1 ? v : `second:${k}`
                    },
                })
            }
            let fdData = path.resolve(fdTmp, 'pd', 'get-once')
            let m = await estimKeys(ott, name, symbol, interval, d.fdOhlc, d.fdParam, d.timeStart, d.timeEnd, 'long', keys, fdData, opt)
            assert.deepStrictEqual(Object.entries(nRead).filter(([, n]) => n !== 1), [])
            assert.ok(Object.keys(nRead).length >= Object.keys(optQuick).length + 2, '鑑別前提: 全部之鍵皆經讀取')
            assert.deepStrictEqual(m.bestSolution, ref.m.bestSolution)
            assert.strictEqual(m.stopExecutions, ref.m.stopExecutions)
            assert.deepStrictEqual(filesOf(fdData), ref.files)
        })

        it('經estimFinder原樣傳遞至estimKeys', async function() {
            this.timeout(120000)
            let pv = spyOf()
            let fdData = path.resolve(fdTmp, 'pd', 'finder')
            await estimFinder(ott, name, symbol, interval, d.fdOhlc, d.fdParam, fdData, { ...optQuick, mode: 'long', comps: '1,0,0', timeStart: d.timeStart, timeEnd: d.timeEnd, provideData: pv })
            assert.deepStrictEqual(pv.args, [[d.timeStart, d.timeEnd]])
            assert.ok(readStrategies(fdData).length >= 1)
        })

    })

})
