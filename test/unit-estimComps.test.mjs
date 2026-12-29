import assert from 'assert'
import fs from 'fs'
import estimComps from '../src/estimComps.mjs'
import readStrategies from '../src/readStrategies.mjs'
import genTid from '../src/genTid.mjs'
import ott from 'w-trade-backtest/src/ott.mjs'
import { buildFdTmp, buildFdData, name, symbol, interval } from './unit-setup.mjs'


//規格來源: src/estimComps.mjs
//  estimComps(ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, mode, comps, fdData, opt):
//    comps以wsemi sep依','切割(自動trim並剔除空段), 須恰為3段否則throw
//    3段依序為由keysNorm、keysIndex與keysVolumn各隨機挑選之key個數, 為0者不挑
//    各類以wsemi randomIntsNdpRange不重複取樣後, 交由estimPicks與estimKeys
//  觀察方式: 以超出資料範圍之timeEnd呼叫, keys非空則通過keys檢核後停在w-data-tdprovide之時間範圍檢核,
//    keys為空則停在estimKeys之keys檢核, 兩者錯誤訊息不同, 故可驗證各類挑選是否生效


let fdTmp = buildFdTmp('estimComps')


let keyNormA = 'btc_4hr_ma_1day'
let keyNormB = 'btc_4hr_rsi'
let keyIndex = 'index_fear_greed'
let keyVolumn = 'btc_4hr_vbs_ratio'
let keysParam = [keyNormA, keyNormB, keyIndex, keyVolumn]


let d = null


//timeEndOut: 超出測試資料範圍之結束時間
let timeEndOut = '2099-01-01T00:00:00'


//empty: 過濾函數, 將該類清空
let empty = () => {
    return []
}


//call: 以合法引數為底, 依ov覆寫指定引數後呼叫
let call = (ov = {}) => {
    let a = {
        name,
        symbol,
        interval,
        fdOhlc: d.fdOhlc,
        fdParam: d.fdParam,
        timeStart: d.timeStart,
        timeEnd: timeEndOut, //超出資料範圍, 使keys非空時停在w-data-tdprovide之時間範圍檢核
        mode: 'long',
        comps: '1,0,0',
        fdData: d.fdData,
        opt: {},
        ...ov,
    }
    return estimComps(ott, a.name, a.symbol, a.interval, a.fdOhlc, a.fdParam, a.timeStart, a.timeEnd, a.mode, a.comps, a.fdData, a.opt)
}


describe('estimComps', function() {

    before(function() {
        d = buildFdData(fdTmp, 'comps', keysParam, { n: 10 })
    })

    after(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
    })

    describe('comps格式', function() {

        it('非3段時throw', async function() {
            await assert.rejects(call({ comps: '1,2' }), /^Error: invalid comps: must be a string 'a,b,c' of three counts$/)
            await assert.rejects(call({ comps: '1,2,3,4' }), /^Error: invalid comps: must be a string 'a,b,c' of three counts$/)
            await assert.rejects(call({ comps: '1' }), /^Error: invalid comps: must be a string 'a,b,c' of three counts$/)
        })

        it('空段不略過: 以逗號切開須恰為3段且皆非空, 否則throw(WS-RG-02)', async function() {
            for (let comps of ['2,,1,0', '2,1,0,', ',2,1,0', '1,,2', '1,0,', ',1,0', '1, ,0', ',,', '2, ,1,0']) {
                await assert.rejects(call({ comps }), (err) => {
                    assert.strictEqual(err.message, `invalid comps: must be a string 'a,b,c' of three counts`, comps)
                    return true
                })
            }
        })

        it('各段前後空白被trim, 不影響解析', async function() {
            //' 1 , 0 , 0 '等同'1,0,0', 應挑到1個key而通過keys檢核
            await assert.rejects(call({ comps: ' 1 , 0 , 0 ' }), /timeEndData/)
        })

        it('任一段非0以上之整數時throw, 不當成0或取整(WS-RG-02)', async function() {
            for (let comps of ['x,1,0', '1,x,0', '1,0,x', '-2,1,0', '1,-1,0', '2.6,1,0', '1,0,0.5', '0x1,0,0', 'NaN,0,0', '1,0,Infinity', '1,0,1e999', '9007199254740992,0,0']) {
                await assert.rejects(call({ comps }), (err) => {
                    assert.strictEqual(err.message, `invalid comps: must be a string 'a,b,c' of three counts`, comps)
                    return true
                })
            }
        })

        it('整數之其他寫法照常採用', async function() {
            for (let comps of ['1,0,0', '01,0,0', '1.0,0,0', '+1,0,0']) {
                await assert.rejects(call({ comps }), /timeEndData/, comps)
            }
        })

        it('comps非有效字串時throw', async function() {
            await assert.rejects(call({ comps: '' }), /invalid comps/)
            await assert.rejects(call({ comps: null }), /invalid comps/)
        })

    })

    describe('各類挑選', function() {

        it('三段皆為0時未挑任何key, estimKeys於keys檢核reject', async function() {
            await assert.rejects(call({ comps: '0,0,0' }), /invalid keys/)
        })

        it('第1段對應一般類: 僅一般類有key時仍可挑出', async function() {
            await assert.rejects(call({
                comps: '1,0,0',
                opt: { funFilterKeysIndex: empty, funFilterKeysVolumn: empty },
            }), /timeEndData/)
        })

        it('第2段對應指數類: 僅指數類有key時仍可挑出', async function() {
            await assert.rejects(call({
                comps: '0,1,0',
                opt: { funFilterKeysNorm: empty, funFilterKeysVolumn: empty },
            }), /timeEndData/)
        })

        it('第3段對應成交量類: 僅成交量類有key時仍可挑出', async function() {
            await assert.rejects(call({
                comps: '0,0,1',
                opt: { funFilterKeysNorm: empty, funFilterKeysIndex: empty },
            }), /timeEndData/)
        })

        it('向已清空之類別挑選時, 取樣範圍上界為-1而throw', async function() {
            //pkn以randomIntsNdpRange(0, size(arr)-1, n)取樣, 空陣列時上界為-1, vstart(0)大於vend(-1)
            //wsemi 1.9.70起範圍錯誤訊息為'invalid vstart: must be <= vend'(不帶輸入值), 須指出vstart與vend之大小關係, 以別於'invalid vstart: must be an integer'
            await assert.rejects(call({
                comps: '1,0,0',
                opt: { funFilterKeysNorm: empty },
            }), /invalid vstart: must be <= vend/)
        })

        it('挑選個數超過該類key數時, 取樣結果以該類key數為上限', async function() {
            //一般類僅2個key, 要求4個時仍可挑出(非空)而通過keys檢核
            await assert.rejects(call({
                comps: '4,0,0',
                opt: { funFilterKeysIndex: empty, funFilterKeysVolumn: empty },
            }), /timeEndData/)
        })

        it('0以上之安全整數皆收, 大於該類key數者取該類全部, 給不給opt.random皆同(WS-RG-02)', async function() {
            //一般類2個key、指數類1個、成交量類1個; 由替身評估核心取得挑出之key(摘要不過門檻, 不寫檔)
            for (let n of ['3', '4294967295', '4294967296', '5000000000', '9007199254740991']) {
                for (let random of [null, () => 0]) {
                    let ks = null
                    await call({
                        timeEnd: d.timeEnd,
                        comps: `${n},${n},0`,
                        opt: {
                            random,
                            Np: 4,
                            Nl: 1,
                            NContiguous: 1,
                            LocalSearchMethod: 'None',
                            funRunStrategyCustom: async ({ strategy }) => {
                                ks = strategy.conds.map((c) => c.key)
                                return { summary: { numTrade: 0, rWin: '', uEquityFinal: 1000, rEquivalentCumuProfitOrLossFinalNormYear: '' } }
                            },
                        },
                    })
                    assert.deepStrictEqual([...ks].sort(), [keyNormA, keyNormB, keyIndex].sort(), `${n} ${random === null ? '未給' : '給'}opt.random`)
                }
            }
        })

    })

    describe('端對端求解', function() {

        it('comps=1,0,0且一般類僅1個key時, 產出策略之tid即該key所組成', async function() {
            this.timeout(120000)

            let dd = buildFdData(fdTmp, 'e2e', [keyNormA, keyIndex, keyVolumn], { n: 20 })

            await estimComps(ott, name, symbol, interval, dd.fdOhlc, dd.fdParam, dd.timeStart, dd.timeEnd, 'long', '1,0,0', dd.fdData, {
                thsTp: [3],
                thsSl: [2],
                thNumTrade: 1,
                thRWin: 0,
                thREquivalentCumuProfitOrLossFinalNormYear: -1e9,
            })

            let ss = readStrategies(dd.fdData)
            assert.ok(ss.length > 0, '門檻放寬時須有策略檔寫出')

            let tid = genTid('btc', '4hr', 'long', [keyNormA])
            ss.forEach((s) => {
                assert.strictEqual(s.tid, tid, `檔名 ${s.name}`)
            })
        })

    })

    describe('輸入檢核', function() {

        it('name非有效字串時reject', async function() {
            await assert.rejects(call({ name: '' }), /invalid name/)
            await assert.rejects(call({ name: null }), /invalid name/)
        })

        it('symbol非有效字串時reject', async function() {
            await assert.rejects(call({ symbol: '' }), /invalid symbol/)
        })

        it('interval非有效字串時reject', async function() {
            await assert.rejects(call({ interval: '' }), /invalid interval/)
        })

        it('fdOhlc非有效字串時reject', async function() {
            await assert.rejects(call({ fdOhlc: '' }), /invalid fdOhlc/)
        })

        it('fdParam非有效字串時reject', async function() {
            await assert.rejects(call({ fdParam: '' }), /invalid fdParam/)
        })

        it('timeStart非有效字串時reject', async function() {
            await assert.rejects(call({ timeStart: '' }), /invalid timeStart/)
        })

        it('timeEnd非有效字串時reject', async function() {
            await assert.rejects(call({ timeEnd: '' }), /invalid timeEnd/)
        })

        it('mode非long或short時reject', async function() {
            await assert.rejects(call({ mode: 'buy' }), /invalid mode/)
        })

        it('fdData非有效字串時reject', async function() {
            await assert.rejects(call({ fdData: '' }), /invalid fdData/)
        })

    })

})
