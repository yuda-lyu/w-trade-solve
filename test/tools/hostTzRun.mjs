//以指定之主機時區(呼叫端以env.TZ指定)、固定之「現在」與固定亂數執行estimKeys, 供unit-hostTz.test.mjs以子行程呼叫(本檔不帶.test.中綴, 不會被mocha當測試檔抓取)
//  用法: node test/tools/hostTzRun.mjs <暫存根資料夾>
//  輸出(JSON, 末行): offsets(本機於2025-01-01、2025-07-01之getTimezoneOffset, 供呼叫端確認env.TZ已生效)、probes(ott之現在與帶標籤之format、utc())、runs(各執行之求解結果與策略檔原文, 依檔名排序)
//  K線為30分鐘共96根, 首根與末根之標籤'2025-03-09T02:30:00'與'2025-03-11T02:00:00'(差47.5小時: 'open'之回測天數為1, 'span'計至末根收盤滿48小時為2),
//  固定之「現在」為台北2025-03-09T02:30:00(=2025-03-08T18:30:00Z); 該牆鐘時刻落在America/New_York之日光節約空窗(2025-03-09 02:00~03:00不存在)
//  各執行前先清除其策略夾, 讀回者必為本次寫出


let RealDate = Date
let fixed = RealDate.parse('2025-03-08T18:30:00Z')


//FixedDate, 無參數之建構與now()固定於指定瞬時, 其餘行為同原生Date
class FixedDate extends RealDate {
    constructor(...args) {
        if (args.length === 0) {
            super(fixed)
        }
        else {
            super(...args)
        }
    }

    static now() {
        return fixed
    }
}
globalThis.Date = FixedDate


let offsets = [new RealDate(2025, 0, 1).getTimezoneOffset(), new RealDate(2025, 6, 1).getTimezoneOffset()]


let fs = (await import('fs')).default
let path = (await import('path')).default
let { default: estimKeys } = await import('../../src/estimKeys.mjs')
let { default: ott } = await import('w-trade-backtest/src/ott.mjs')


let fdTmp = process.argv[2]


//mulberry32, 固定種子之亂數(交給最佳化演算法, 使各主機時區之求解過程相同)
let mulberry32 = (a) => () => {
    a |= 0
    a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
}


//times, 30分鐘K線之標籤, 以UTC運算產生字串(與主機時區無關)
let n = 96
let base = RealDate.UTC(2025, 2, 9, 2, 30, 0)
let times = []
for (let i = 0; i < n; i++) {
    times.push(new RealDate(base + i * 1800 * 1000).toISOString().slice(0, 19))
}


let name = 'btc'
let symbol = 'BTCUSDT'
let interval = '30m'
let keys = ['btc_30m_ma_1day']


let fdOhlc = path.resolve(fdTmp, 'data-ohlc')
let fdParam = path.resolve(fdTmp, 'data-param')
fs.mkdirSync(fdOhlc, { recursive: true })
fs.mkdirSync(fdParam, { recursive: true })


let c = 100
let arrOhlc = []
let arrParam = []
for (let i = 0; i < n; i++) {
    let o = c
    c = Math.max(1, c + Math.sin(i * 0.71) * 2 + Math.cos(i * 0.23) * 1.5)
    arrOhlc.push({ time: times[i], Open: o, High: Math.max(o, c) + 1, Low: Math.min(o, c) - 1, Close: c })
    arrParam.push({ time: times[i], param: Math.sin(i * 0.37) })
}
fs.writeFileSync(path.resolve(fdOhlc, `${name}_price_${interval}.json`), JSON.stringify(arrOhlc), 'utf8')
fs.writeFileSync(path.resolve(fdParam, `${keys[0]}.json`), JSON.stringify(arrParam), 'utf8')


let solve = async (tag, optTime) => {
    let fdData = path.resolve(fdTmp, tag)
    fs.rmSync(fdData, { recursive: true, force: true }) //前次殘留之策略檔不得充當本次寫出者
    let m = await estimKeys(ott, name, symbol, interval, fdOhlc, fdParam, times[0], times[n - 1], 'long', keys, fdData, {
        thsTp: [3],
        thsSl: [2],
        thNumTrade: 1,
        thRWin: 0,
        thREquivalentCumuProfitOrLossFinalNormYear: -1e9,
        Np: 6,
        NContiguous: 3,
        UseRepeat: false,
        UseImmigration: false,
        random: mulberry32(20261204),
        ...optTime,
    })
    let files = fs.readdirSync(fdData).sort().map((fn) => ({ fn, text: fs.readFileSync(path.resolve(fdData, fn), 'utf8') }))
    return { tag, fitness: m.bestSolution.fitness, ps: m.bestSolution.ps.map((p) => p.value), stopMode: m.stopMode, stopExecutions: m.stopExecutions, files }
}


//probes, 本套件文件建議之ott於各主機之值: 現在、空窗內之標籤、兩者之utc()
let fmt = (o) => o.format('YYYY-MM-DDTHH:mm:ssZ')
let probes = {
    now: fmt(ott()),
    nowUtc: ott().utc().format('YYYY-MM-DDTHH:mm:ss'),
    label: fmt(ott('2025-03-09T02:30:00')),
    labelUtc: ott('2025-03-09T02:30:00').utc().format('YYYY-MM-DDTHH:mm:ss'),
    labelMs: ott('2025-03-09T02:30:00').valueOf(),
}


let runs = [
    await solve('open', {}),
    await solve('span', { intervalSec: 1800, timeBasis: 'span' }),
]


process.stdout.write(`\n${JSON.stringify({ offsets, probes, runs })}\n`)
