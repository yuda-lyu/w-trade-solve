import path from 'path'
import each from 'lodash-es/each.js'
import get from 'lodash-es/get.js'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import dataProvide from 'w-data-tdprovide'
import estimKeys from './estimKeys.mjs'
import { chkFdData } from './_fsData.mjs'


//readFilter, 讀取過濾函數: 未給(undefined或null)回傳null, 給了而非函數即拋錯, 不當成不過濾(過濾決定求解所用之欄位)
let readFilter = (opt, key) => {
    let f = get(opt, key, null)
    if (f !== null && !isfun(f)) {
        throw new Error(`invalid opt.${key}: must be a function`)
    }
    return f
}


/**
 * 由fdParam內全部指標key分類後挑選keys，再率定各key之門檻與止盈止損，求解最佳策略
 *
 * 先由fdParam列舉全部指標key並依字碼單元(UTF-16)排序，再依名稱分為3類: 開頭為'index_'者為keysIndex(指數類)、含'_vbs_'者為keysVolumn(成交量類)、其餘為keysNorm(一般類)；各類內皆為排序後之順序，不隨檔案系統之列舉順序而異
 * 分類後各類可經opt內對應之過濾函數再行篩選，接著呼叫funPickKeys由3類挑出待率定之keys，最後交由estimKeys求解
 * name、symbol、interval、fdOhlc、fdParam、timeStart、timeEnd、fdData無效(含NUL字元、或本身為指向資料夾之連結亦同)或mode非'long'或'short'或funPickKeys非函數時throw；opt.funFilterKeysNorm、opt.funFilterKeysIndex、opt.funFilterKeysVolumn給予而非函數時亦throw(先於列舉指標key)，undefined與null為未給
 * fdData無法建立、讀不出既有策略檔或寫入策略檔失敗時reject(訊息與code同estimKeys)
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-trade-solve/blob/master/test/unit-estimPicks.test.mjs Github}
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
 * @param {Function} funPickKeys 輸入挑選keys函數，傳入{keysNorm,keysIndex,keysVolumn}物件，回傳待率定之指標key字串陣列
 * @param {String} fdData 輸入儲存策略資料夾字串(不可含NUL字元，不可為指向資料夾之連結)，不存在時自動建立，無法建立、讀不出既有策略檔或寫入策略檔失敗時reject
 * @param {Object} [opt={}] 輸入設定物件，預設{}，其餘欄位皆傳遞至estimKeys；其中provideData只供estimKeys取序列，不用於列舉指標key，列舉仍讀fdParam，故給予時fdParam亦須有效
 * @param {Function} [opt.funFilterKeysNorm=null] 輸入過濾一般類key之async函數，傳入keysNorm陣列回傳過濾後陣列，預設null
 * @param {Function} [opt.funFilterKeysIndex=null] 輸入過濾指數類key之async函數，傳入keysIndex陣列回傳過濾後陣列，預設null
 * @param {Function} [opt.funFilterKeysVolumn=null] 輸入過濾成交量類key之async函數，傳入keysVolumn陣列回傳過濾後陣列，預設null
 * @returns {Promise} 回傳Promise，resolve為undefined
 * @example
 *
 * import ott from 'w-trade-backtest/src/ott.mjs'
 *
 * //funPickKeys, 由一般類挑第1個key為待率定key
 * let funPickKeys = ({ keysNorm, keysIndex, keysVolumn }) => {
 *     return [keysNorm[0]]
 * }
 *
 * await estimPicks(ott, 'btc', 'BTCUSDT', '4hr', './data/ohlc', './data/param', '2022-07-01T00:00:00', '2025-04-08T00:00:00', 'long', funPickKeys, './data/strategy', {})
 *
 */
let estimPicks = async (ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, mode, funPickKeys, fdData, opt = {}) => {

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
    if (!isfun(funPickKeys)) {
        throw new Error(`funPickKeys is not a function`)
    }
    chkFdData(fdData)
    fdData = path.resolve(fdData) //於呼叫當時定案: 過濾函數可為async, 呼叫estimKeys時工作目錄可能已切換

    let funFilterKeysNorm = readFilter(opt, 'funFilterKeysNorm')
    let funFilterKeysIndex = readFilter(opt, 'funFilterKeysIndex')
    let funFilterKeysVolumn = readFilter(opt, 'funFilterKeysVolumn')

    //provideData, 只用於列舉指標key, 不採用opt.provideData(其介面未必有列舉之函數)
    let provideData = dataProvide(fdOhlc, fdParam)

    //fdOhlc, fdParam, 理由同fdData; 已由dataProvide檢測
    fdOhlc = path.resolve(fdOhlc)
    fdParam = path.resolve(fdParam)

    //keysParam, 依字碼單元排序: 列舉之順序因檔案系統而異, 排序使同一輸入與同一亂數序列之挑選結果相同
    let keysParam = [...provideData.getKeysParam()].sort()
    // console.log('keysParam', keysParam)

    //keysIndex, keysVolumn, keysNorm
    let keysIndex = []
    let keysVolumn = []
    let keysNorm = []
    each(keysParam, (v) => {
        let b1 = v.indexOf('index_') === 0
        let b2 = v.indexOf('_vbs_') >= 0
        let b3 = !(b1 || b2)
        if (b1) {
            keysIndex.push(v)
        }
        else if (b2) {
            keysVolumn.push(v)
        }
        else if (b3) {
            keysNorm.push(v)
        }
    })
    // console.log('keysIndex', keysIndex)
    // console.log('keysVolumn', keysVolumn)
    // console.log('keysNorm', keysNorm)
    // console.log(size(keysIndex) + size(keysVolumn) + size(keysNorm))

    if (funFilterKeysNorm !== null) {
        keysNorm = await funFilterKeysNorm(keysNorm)
    }
    if (funFilterKeysIndex !== null) {
        keysIndex = await funFilterKeysIndex(keysIndex)
    }
    if (funFilterKeysVolumn !== null) {
        keysVolumn = await funFilterKeysVolumn(keysVolumn)
    }

    //keys
    let keys = funPickKeys({ keysNorm, keysIndex, keysVolumn })
    // console.log('keys', keys)

    //estimKeys
    await estimKeys(ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, mode, keys, fdData, opt)

}


export default estimPicks
