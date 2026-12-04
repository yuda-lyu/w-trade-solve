import assert from 'assert'
import { spawnSync } from 'child_process'
import { fileURLToPath } from 'url'


//規格來源: w-trade-backtest/src/ott.mjs(本套件原有之src/ott.mjs已刪, 使用端改用該檔, 本檔即對相依之契約測試)
//  nowTpeStr()回傳當下台北時間字串'YYYY-MM-DDTHH:mm:ssZ'、nowTpeStrp()回傳'YYYYMMDDHHmmss'; 台北時區固定, 不隨主機時區
//  主機時區以子行程之env.TZ指定, 並斷言getTimezoneOffset確已生效(Git Bash之TZ=區/城不傳給原生程式, 故不用)


let fpRunner = fileURLToPath(new URL('./tools/nowRunner.mjs', import.meta.url))


//zones, 主機時區與其於2025-01-01、2025-07-01之getTimezoneOffset(分鐘), 供確認env.TZ已生效
let zones = {
    'Asia/Taipei': [-480, -480],
    'UTC': [0, 0],
    'America/New_York': [300, 240],
    'Europe/London': [0, -60],
    'Australia/Lord_Howe': [-660, -630],
    'Pacific/Apia': [-780, -780],
}


//cases, 固定之瞬時與其台北時間(以UTC+8手算)
//  前4例之台北牆鐘時刻落在某主機時區之日光節約空窗或整日被跳過之日: 倫敦(2025-03-30 01:00~02:00)、紐約(2025-03-09 02:00~03:00)、Lord Howe(2025-10-05 02:00~02:30)、Apia(2011-12-30整日)
//  其後為跨年、閏日、非閏世紀年(2100年無2/29)之跨月、日末(含毫秒); 末例為台北歷史夏令時間(1979-07-01起UTC+9), 固定偏移之時區不能代替Asia/Taipei
let cases = [
    { at: '2025-03-29T17:30:00Z', str: '2025-03-30T01:30:00+08:00', strp: '20250330013000' },
    { at: '2025-03-08T18:30:00Z', str: '2025-03-09T02:30:00+08:00', strp: '20250309023000' },
    { at: '2025-10-04T18:15:07Z', str: '2025-10-05T02:15:07+08:00', strp: '20251005021507' },
    { at: '2011-12-30T04:00:09Z', str: '2011-12-30T12:00:09+08:00', strp: '20111230120009' },
    { at: '2025-12-31T16:00:00Z', str: '2026-01-01T00:00:00+08:00', strp: '20260101000000' },
    { at: '2024-02-28T16:00:01Z', str: '2024-02-29T00:00:01+08:00', strp: '20240229000001' },
    { at: '2100-02-28T16:00:00Z', str: '2100-03-01T00:00:00+08:00', strp: '21000301000000' },
    { at: '2026-06-30T15:59:59.999Z', str: '2026-06-30T23:59:59+08:00', strp: '20260630235959' },
    { at: '1979-06-30T16:00:00Z', str: '1979-07-01T01:00:00+09:00', strp: '19790701010000' },
]


let run = (tz) => {
    let p = spawnSync(process.execPath, [fpRunner, ...cases.map((c) => c.at)], { env: { ...process.env, TZ: tz }, encoding: 'utf8', windowsHide: true, timeout: 60000 })
    assert.strictEqual(p.status, 0, `子行程失敗(${tz}): ${p.stderr}`)
    return JSON.parse(p.stdout)
}


describe('ott之現在字串', function() {

    for (let tz of Object.keys(zones)) {
        it(`主機時區${tz}: nowTpeStr、nowTpeStrp皆為台北時間`, function() {
            let r = run(tz)
            assert.deepStrictEqual(r.offsets, zones[tz], `env.TZ未生效: ${tz}`)
            assert.strictEqual(r.results.length, cases.length)
            cases.forEach((c, i) => {
                assert.strictEqual(r.results[i].at, c.at)
                assert.strictEqual(r.results[i].nowTpeStr, c.str, `${tz} ${c.at}`)
                assert.strictEqual(r.results[i].nowTpeStrp, c.strp, `${tz} ${c.at}`)
                assert.strictEqual(r.results[i].viaMapStr, c.str, `作為回呼 ${tz} ${c.at}`)
                assert.strictEqual(r.results[i].viaMapStrp, c.strp, `作為回呼 ${tz} ${c.at}`)
            })
        })
    }

})
