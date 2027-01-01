import get from 'lodash-es/get.js'
import sample from 'lodash-es/sample.js'
import isestr from 'wsemi/src/isestr.mjs'
import estimComps from './estimComps.mjs'
import { chkFdData } from './_fsData.mjs'
import { chkRandom, randIntOf } from './_random.mjs'


//isGiven, 未給者為undefined或null; 給了者(含空字串)原樣交由estimComps檢測, 無效即拋錯, 不改用隨機值或預設(方向、期間與組成決定求解所用之資料)
let isGiven = (v) => v !== undefined && v !== null


/**
 * 以隨機之交易方向與指標組成求解最佳策略
 *
 * 供批次探索用之進入點，未指定時mode由'long'與'short'隨機取一，comps由18種預設組成隨機取一，故重複呼叫即可隨機探索各種策略
 * 未指定時timeStart預設為'2022-07-01T00:00:00'，timeEnd則依mode給予不同值: 做多為'2025-04-08T00:00:00'(須涵蓋暴跌數據)，做空為'2025-10-06T00:00:00'(須涵蓋暴漲數據)，藉此提高率定難度
 * 給予opt.random(產生[0,1)之函數，同w-optimization之opt.random)時，選多空(未給mode時)、選組成(未給comps時)、各類挑key(estimComps)與最佳化函數之一切隨機取值皆只經它，依序為: 多空1次、組成1次、各類key依一般、指數、成交量之序，其後交由最佳化函數；取整數時只有一個候選者不呼叫(如各類只有1個key而挑1個)；故同一輸入與同一random序列之求解結果逐位相同(solve.timeSolved與summary.timeTest為當下時刻除外；候選之key先經排序，結果不隨檔案系統之列舉順序而異)；未給時同既有(Math.random、lodash sample與wsemi randomIntsNdpRange)
 * 給予opt.mode、opt.timeStart、opt.timeEnd、opt.comps而無效(含空字串)時throw，不改用隨機值或預設，訊息同estimComps；undefined與null為未給
 * name、symbol、interval、fdOhlc、fdParam與fdData無效(含NUL字元、或本身為指向資料夾之連結亦同)時throw；opt.random給了而非函數時throw 'invalid opt.random: must be a function'(先於任何取值、建夾與載入數據)
 * fdData無法建立、讀不出既有策略檔或寫入策略檔失敗時reject(訊息與code同estimKeys)
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-trade-solve/blob/master/test/unit-estimFinder.test.mjs Github}
 * @function
 * @param {Function} ott 輸入時區時間函數，傳入時間字串回傳dayjs時間物件，可用w-trade-backtest/src/ott.mjs
 * @param {String} name 輸入幣種名稱字串，例如'btc'
 * @param {String} symbol 輸入交易對名稱字串，例如'BTCUSDT'
 * @param {String} interval 輸入K線週期字串，例如'4hr'
 * @param {String} fdOhlc 輸入儲存K線(ohlc)序列資料夾字串
 * @param {String} fdParam 輸入儲存指標參數序列資料夾字串
 * @param {String} fdData 輸入儲存策略資料夾字串(不可含NUL字元，不可為指向資料夾之連結)，不存在時自動建立，無法建立、讀不出既有策略檔或寫入策略檔失敗時reject
 * @param {Object} [opt={}] 輸入設定物件，預設{}，全部欄位皆傳遞至estimComps；給provideData時fdParam亦須有效(見estimPicks)
 * @param {String} [opt.mode=null] 輸入交易方向字串，可選'long'或'short'，未給予時隨機取一，給予而無效時throw，預設null
 * @param {String} [opt.timeStart='2022-07-01T00:00:00'] 輸入回測起始時間字串，格式'YYYY-MM-DDTHH:mm:ss'，給予而非有效字串或格式不合時throw(見estimKeys)，預設'2022-07-01T00:00:00'
 * @param {String} [opt.timeEnd=null] 輸入回測結束時間字串，格式同opt.timeStart，未給予時做多為'2025-04-08T00:00:00'、做空為'2025-10-06T00:00:00'，給予而非有效字串或格式不合時throw，預設null
 * @param {String} [opt.comps=null] 輸入指標組成字串，例如'2,1,0'，未給予時由18種預設組成隨機取一，給予而無效時throw(見estimComps)，預設null
 * @param {Function} [opt.random=null] 輸入產生[0,1)之函數(同w-optimization之opt.random，回傳值不檢)，給予時選多空、選組成、挑key與最佳化之隨機取值皆只經它，undefined與null為未給，給了而非函數即throw，須為opt之自有可列舉屬性(繼承或不可列舉之屬性，選多空、選組成與挑key會用到而最佳化函數收不到)，預設null
 * @returns {Promise} 回傳Promise，resolve為undefined
 * @example
 *
 * import ott from 'w-trade-backtest/src/ott.mjs'
 *
 * //mode與comps皆隨機, 適合以迴圈重複呼叫批次探索
 * await estimFinder(ott, 'btc', 'BTCUSDT', '4hr', './data/ohlc', './data/param', './data/strategy', {})
 *
 * //給予opt.random(例如wsemi之pseudoRandom(種子, true)), 同一種子之求解結果可重現
 * import pseudoRandom from 'wsemi/src/pseudoRandom.mjs'
 * await estimFinder(ott, 'btc', 'BTCUSDT', '4hr', './data/ohlc', './data/param', './data/strategy', { random: pseudoRandom(123, true) })
 *
 */
let estimFinder = async (ott, name, symbol, interval, fdOhlc, fdParam, fdData, opt = {}) => {

    if (!isestr(name)) {
        throw new Error('invalid name: must be a non-empty string')
    }
    if (!isestr(symbol)) {
        throw new Error('invalid symbol: must be a non-empty string')
    }
    if (!isestr(interval)) {
        throw new Error('invalid interval: must be a non-empty string')
    }
    if (!isestr(fdOhlc)) {
        throw new Error('invalid fdOhlc: must be a non-empty string')
    }
    if (!isestr(fdParam)) {
        throw new Error('invalid fdParam: must be a non-empty string')
    }
    chkFdData(fdData)

    //random, 給了須為函數(未給為null, 給了而非函數即throw, 先於任何取值、建夾與載入數據)
    let random = chkRandom(get(opt, 'random', null))

    let useMode = get(opt, 'mode', null)
    let useTimeStart = get(opt, 'timeStart', null)
    let useTimeEnd = get(opt, 'timeEnd', null)
    let useComps = get(opt, 'comps', null)

    //mode
    let mode = ''
    if (isGiven(useMode)) {
        mode = useMode
    }
    else if (random !== null) {
        mode = random() < 0.5 ? `long` : `short` //給了opt.random時只經它
    }
    else {
        mode = Math.random() < 0.5 ? `long` : `short`
    }

    //timeStart
    let timeStart = '2022-07-01T00:00:00'
    if (isGiven(useTimeStart)) {
        timeStart = useTimeStart
    }

    //timeEnd
    let timeEnd = ''
    if (isGiven(useTimeEnd)) {
        timeEnd = useTimeEnd
    }
    else {
        if (mode === 'long') {
            timeEnd = '2025-04-08T00:00:00' //做多策略須使用至4/8暴跌數據, 提高難度 [tag:提高率定難度]
        }
        else {
            timeEnd = '2025-10-06T00:00:00' //做空策略須使用至10/6暴漲數據, 增加難度 [tag:提高率定難度]
        }
    }

    //comps
    let compsAll = [

        '2,0,0',
        '3,0,0',
        '4,0,0',
        '2,1,0',
        '3,1,0',
        '4,1,0',
        '2,2,0',
        '3,2,0',
        '4,2,0',

        '2,0,1',
        '3,0,1',
        '4,0,1',
        '2,1,1',
        '3,1,1',
        '4,1,1',
        '2,2,1',
        '3,2,1',
        '4,2,1',

    ]
    let comps = ''
    if (isGiven(useComps)) {
        comps = useComps
    }
    else if (random !== null) {
        comps = compsAll[randIntOf(random, 0, compsAll.length - 1)] //給了opt.random時只經它
    }
    else {
        comps = sample(compsAll) //例如comps='2,1,0', 此為挑2種norm, 1種index, 0種volumn
    }

    //estimComps
    await estimComps(ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, mode, comps, fdData, opt)

}


export default estimFinder
