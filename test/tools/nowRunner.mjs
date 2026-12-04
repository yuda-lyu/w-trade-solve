//以固定之瞬時與主機時區取w-trade-backtest/src/ott.mjs之「現在」字串, 供unit-ott.test.mjs以子行程呼叫(主機時區由呼叫端以env.TZ指定; 本檔不帶.test.中綴, 不會被mocha當測試檔抓取)
//  用法: node test/tools/nowRunner.mjs <ISO瞬時字串> [<ISO瞬時字串> ...]
//  輸出(JSON): offsets(本機於2025-01-01、2025-07-01之getTimezoneOffset, 供呼叫端確認env.TZ已生效)、results(各瞬時之nowTpeStr、nowTpeStrp, 及兩者作為map回呼〔收到引數〕時之值viaMapStr、viaMapStrp)
//  每個瞬時先取nowTpeStrp再取nowTpeStr, 兩者互不依賴呼叫先後


let RealDate = Date
let fixed = 0


//FixedDate, 無參數之建構與now()固定於當下指定之瞬時, 其餘行為同原生Date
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


let { nowTpeStr, nowTpeStrp } = await import('w-trade-backtest/src/ott.mjs')


let results = process.argv.slice(2).map((at) => {
    fixed = RealDate.parse(at)
    let strp = nowTpeStrp()
    let str = nowTpeStr()
    return { at, nowTpeStr: str, nowTpeStrp: strp, viaMapStr: [0].map(nowTpeStr)[0], viaMapStrp: [0].map(nowTpeStrp)[0] }
})


process.stdout.write(JSON.stringify({ offsets, results }))
