import get from 'lodash-es/get.js'
import every from 'lodash-es/every.js'
import map from 'lodash-es/map.js'
import size from 'lodash-es/size.js'
import iseint from 'wsemi/src/iseint.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import randomIntsNdpRange from 'wsemi/src/randomIntsNdpRange.mjs'
import estimPicks from './estimPicks.mjs'
import { chkFdData } from './_fsData.mjs'
import { chkRandom, randIntsNdpOf } from './_random.mjs'


/**
 * 依指標組成comps隨機挑選keys，再率定各key之門檻與止盈止損，求解最佳策略
 *
 * comps為以逗號分隔之3個數字字串，依序代表由一般類(keysNorm)、指數類(keysIndex)與成交量類(keysVolumn)各隨機挑選之key個數，例如'2,1,0'代表挑2個一般類、1個指數類與0個成交量類，各段前後空白不計，個數超過該類之key數時取該類全部(順序仍為隨機)
 * 未給予opt.random時各類皆以randomIntsNdpRange不重複隨機取樣，故同一comps每次執行所挑之keys不同
 * 給予opt.random(產生[0,1)之函數，同w-optimization之opt.random)時，各類改以它做部分Fisher-Yates之不重複取樣(依一般、指數、成交量之序；只剩一個候選之步不呼叫)，並原樣交給最佳化函數，故同一輸入與同一random序列之結果逐位相同(solve.timeSolved與summary.timeTest除外；候選之順序同estimPicks，不隨檔案系統而異)
 * comps以逗號切開後非恰為3段(空段亦計，例如'2,,1,0'、'2,1,0,')、或任一段非0以上之安全整數(例如'x,1,0'、'-2,1,0'、'2.6,1,0')時throw，opt.random給了而非函數時throw 'invalid opt.random: must be a function'，其餘檢核與分類邏輯同estimPicks(含fdData之檢測，以及fdData無法建立、讀不出既有策略檔或寫入策略檔失敗時reject)
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-trade-solve/blob/master/test/unit-estimComps.test.mjs Github}
 * @function
 * @param {Function} ott 輸入時區時間函數，傳入時間字串回傳dayjs時間物件，可用w-trade-backtest/src/ott.mjs
 * @param {String} name 輸入幣種名稱字串，例如'btc'
 * @param {String} symbol 輸入交易對名稱字串，例如'BTCUSDT'
 * @param {String} interval 輸入K線週期字串，例如'4hr'
 * @param {String} fdOhlc 輸入儲存K線(ohlc)序列資料夾字串
 * @param {String} fdParam 輸入儲存指標參數序列資料夾字串
 * @param {String} timeStart 輸入回測起始時間字串，格式'YYYY-MM-DDTHH:mm:ss'，格式不合者於建立fdData之前throw(見estimKeys)
 * @param {String} timeEnd 輸入回測結束時間字串，格式'YYYY-MM-DDTHH:mm:ss'，格式不合者於建立fdData之前throw(見estimKeys)
 * @param {String} mode 輸入交易方向字串，可選'long'或'short'
 * @param {String} comps 輸入指標組成字串，為逗號分隔之恰3個0以上整數(至安全整數上限)，例如'2,1,0'
 * @param {String} fdData 輸入儲存策略資料夾字串(不可含NUL字元，不可為指向資料夾之連結)，不存在時自動建立，無法建立、讀不出既有策略檔或寫入策略檔失敗時reject
 * @param {Object} [opt={}] 輸入設定物件，預設{}，全部欄位皆傳遞至estimPicks；給provideData時fdParam亦須有效(見estimPicks)
 * @param {Function} [opt.random=null] 輸入產生[0,1)之函數，給予時挑key與最佳化之隨機取值皆只經它，undefined與null為未給，給了而非函數即throw，須為opt之自有可列舉屬性(繼承或不可列舉之屬性，挑key會用到而最佳化函數收不到)，預設null
 * @returns {Promise} 回傳Promise，resolve為undefined
 * @example
 *
 * import ott from 'w-trade-backtest/src/ott.mjs'
 *
 * //comps='2,1,0', 挑2種一般類、1種指數類與0種成交量類
 * await estimComps(ott, 'btc', 'BTCUSDT', '4hr', './data/ohlc', './data/param', '2022-07-01T00:00:00', '2025-04-08T00:00:00', 'long', '2,1,0', './data/strategy', {})
 *
 */
let estimComps = async (ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, mode, comps, fdData, opt = {}) => {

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
    if (!isestr(timeStart)) {
        throw new Error('invalid timeStart: must be a non-empty string')
    }
    if (!isestr(timeEnd)) {
        throw new Error('invalid timeEnd: must be a non-empty string')
    }
    if (mode !== 'long' && mode !== 'short') {
        throw new Error(`invalid mode: must be 'long' or 'short'`)
    }
    if (!isestr(comps)) {
        throw new Error(`invalid comps: must be a string 'a,b,c' of three counts`)
    }
    chkFdData(fdData)

    //random, 給了須為函數(未給為null, 給了而非函數即throw, 先於任何取值、建夾與載入數據)
    let random = chkRandom(get(opt, 'random', null))

    //cs, 例如comps='2,1,0', 此為挑2種norm, 1種index, 0種volumn; 以逗號切開須恰為3段(空段不略過), 各段須為0以上之安全整數(前後空白由iseint與Number不計)
    let cs = comps.split(',')
    if (size(cs) !== 3 || !every(cs, (v) => iseint(v, { min: 0 }))) {
        throw new Error(`invalid comps: must be a string 'a,b,c' of three counts`)
    }
    cs = map(cs, Number)
    // console.log('cs', cs)

    //pkn, 自arr挑n個不重複者, n大於arr之個數時取全部(arr為空者由取樣函數拋錯)
    let pkn = (arr, n) => {
        let up = size(arr) - 1
        n = Math.min(n, size(arr)) //取樣函數之個數另有上限, 先取小者
        let ks = random !== null ? randIntsNdpOf(random, 0, up, n) : randomIntsNdpRange(0, up, n) //給了opt.random時只經它
        let rs = map(ks, (k) => {
            return get(arr, k)
        })
        return rs
    }

    //funPickKeys
    let funPickKeys = ({ keysNorm, keysIndex, keysVolumn }) => {
        let keys = []
        if (cs[0] >= 1) {
            keys = [
                ...keys,
                ...pkn(keysNorm, cs[0]),
            ]
        }
        if (cs[1] >= 1) {
            keys = [
                ...keys,
                ...pkn(keysIndex, cs[1]),
            ]
        }
        if (cs[2] >= 1) {
            keys = [
                ...keys,
                ...pkn(keysVolumn, cs[2]),
            ]
        }
        // console.log('keys', keys)
        return keys
    }

    //estimPicks
    await estimPicks(ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, mode, funPickKeys, fdData, opt)

}


export default estimComps
