import isfun from 'wsemi/src/isfun.mjs'


//_random, opt.random(產生[0,1)之函數, 同w-optimization之opt.random)之檢測與取值(estimFinder之選多空與選組成、estimComps之挑key)
//
//chkRandom(random): 檢測opt.random讀得之值, undefined或null(未給)回null, 函數原樣回傳, 其他(含false、0、''等假值)throw固定訊息(不帶值)
//randIntOf(random, lo, hi): 回傳[lo,hi]內整數, 公式同w-optimization之randInt(floor(r * (hi - lo + 1) + lo), 大於hi時鉗制至hi); lo等於hi(只有一個候選)時直接回傳lo而不呼叫random(此處與w-optimization之randInt一律取值不同, 理由: 使把挑選壓成唯一之呼叫端給了random時, 最佳化函數所收之序列與前版相同)
//randIntsNdpOf(random, lo, hi, n): 回傳[lo,hi]內min(n, 個數)個不重複整數(順序亦隨機), 部分Fisher-Yates(同w-optimization之randIntsNdp), 每步以randIntOf取值(故只剩一個候選之步不呼叫random)
//random之回傳值不檢測(同w-optimization)
//
//自寫之理由: 已依賴之wsemi無收產生函數之不重複抽樣(randomIntsNdpRange用載入時捕捉Math.random之lodash, pseudoRandomIntsNdpRange收種子), w-optimization之同功能為其內部檔(_random.mjs)不對外; wsemi日後提供收產生函數之不重複抽樣時改用之(本檔之randIntsNdpOf隨之移除)


/**
 * 檢測opt.random讀得之值
 *
 * @param {*} random 輸入opt.random讀得之值
 * @returns {Function|null} 回傳函數, 未給(undefined或null)回傳null
 */
let chkRandom = (random) => {
    if (random === undefined || random === null) {
        return null
    }
    if (!isfun(random)) {
        throw new Error('invalid opt.random: must be a function')
    }
    return random
}


/**
 * 以random取[lo,hi]內整數(含兩端), 只有一個候選(lo等於hi)時不呼叫random(與w-optimization之randInt一律取值不同)
 *
 * @param {Function} random 輸入產生[0,1)之函數
 * @param {Integer} lo 輸入下界整數
 * @param {Integer} hi 輸入上界整數
 * @returns {Integer} 回傳整數
 */
let randIntOf = (random, lo, hi) => {
    if (lo > hi) {
        throw new Error('invalid vstart: must be <= vend')
    }
    if (lo === hi) {
        return lo
    }
    let r = Math.floor(random() * (hi - lo + 1) + lo)
    if (r > hi) {
        r = hi
    }
    return r
}


/**
 * 以random取[lo,hi]內min(n, 個數)個不重複整數(部分Fisher-Yates, 順序亦隨機)
 *
 * @param {Function} random 輸入產生[0,1)之函數
 * @param {Integer} lo 輸入下界整數
 * @param {Integer} hi 輸入上界整數
 * @param {Integer} n 輸入個數(正整數)，大於候選數時只取全部候選(個數為min(n, 候選數))
 * @returns {Array} 回傳整數陣列
 */
let randIntsNdpOf = (random, lo, hi, n) => {
    if (lo > hi) {
        throw new Error('invalid vstart: must be <= vend')
    }
    let m = hi - lo + 1
    let k = Math.min(n, m)
    let a = new Array(m)
    for (let i = 0; i < m; i++) {
        a[i] = lo + i
    }
    for (let i = 0; i < k; i++) {
        let j = i + randIntOf(random, 0, m - 1 - i)
        let t = a[i]
        a[i] = a[j]
        a[j] = t
    }
    return a.slice(0, k)
}


export { chkRandom, randIntOf, randIntsNdpOf }
