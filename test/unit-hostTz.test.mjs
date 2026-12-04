import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'
import { fileURLToPath } from 'url'
import { buildFdTmp } from './unit-setup.mjs'


//規格來源: w-trade-backtest之src/ott.mjs(本套件之estimKeys以呼叫端注入之ott取時間, 文件建議用該函數)
//  ott之解讀與主機時區無關: 不帶時差之字串為台北牆鐘, 回傳物件之format()、valueOf()、utc()不受主機時區影響; 回測天數依兩時間標籤之差計
//  故同一輸入、固定之「現在」與固定亂數下, estimKeys落地之策略檔於各主機時區須逐字相同
//  主機時區以子行程之env.TZ指定, 並斷言getTimezoneOffset確已生效(Git Bash之TZ=區/城不傳給原生程式, 故不用)


let fpRunner = fileURLToPath(new URL('./tools/hostTzRun.mjs', import.meta.url))
let fdTmp = buildFdTmp('hostTz')


//zones, 主機時區與其於2025-01-01、2025-07-01之getTimezoneOffset(分鐘), 供確認env.TZ已生效
let zones = {
    'UTC': [0, 0],
    'Asia/Taipei': [-480, -480],
    'America/New_York': [300, 240],
}


//run, 於指定主機時區執行求解, 回傳輸出末行之物件
let run = (tz) => {
    let fd = path.resolve(fdTmp, tz.replace(/\W/g, '_'))
    let p = spawnSync(process.execPath, [fpRunner, fd], { env: { ...process.env, TZ: tz }, encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 64 * 1024 * 1024 })
    assert.strictEqual(p.status, 0, `子行程失敗(${tz}): ${p.stderr}`)
    let lines = p.stdout.trim().split('\n')
    return JSON.parse(lines[lines.length - 1])
}


describe('主機時區無關之求解輸出', function() {

    let res = {}

    before(function() {
        this.timeout(360000)
        for (let tz of Object.keys(zones)) {
            res[tz] = run(tz)
            assert.deepStrictEqual(res[tz].offsets, zones[tz], `env.TZ未生效: ${tz}`)
        }
    })

    after(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
    })

    for (let tz of Object.keys(zones)) {

        it(`主機時區${tz}: ott之現在與標籤、utc()為台北牆鐘之時刻`, function() {
            //固定之「現在」2025-03-08T18:30:00Z即台北2025-03-09T02:30:00(UTC+8手算), 該牆鐘時刻於America/New_York落在日光節約空窗
            assert.deepStrictEqual(res[tz].probes, {
                now: '2025-03-09T02:30:00+08:00',
                nowUtc: '2025-03-08T18:30:00',
                label: '2025-03-09T02:30:00+08:00',
                labelUtc: '2025-03-08T18:30:00',
                labelMs: Date.parse('2025-03-08T18:30:00Z'),
            })
        })

        it(`主機時區${tz}: 策略檔之求解時間、回測時間與回測天數為台北牆鐘之值`, function() {
            //首末根開盤標籤'2025-03-09T02:30:00'、'2025-03-11T02:00:00'差47.5小時: 'open'之整日數為1, 'span'計至末根收盤(加1800秒)滿48小時為2
            let btDays = { open: 1, span: 2 }
            for (let r of res[tz].runs) {
                assert.ok(r.files.length > 0, `${r.tag}: 須有策略檔寫出(鑑別前提)`)
                for (let { text } of r.files) {
                    let data = JSON.parse(text)
                    assert.strictEqual(data.solve.timeSolved, '2025-03-09T02:30:00', `${r.tag} solve.timeSolved`)
                    assert.strictEqual(data.summary.timeTest, '2025-03-09T02:30:00+08:00', `${r.tag} summary.timeTest`)
                    assert.strictEqual(data.summary.btDays, btDays[r.tag], `${r.tag} summary.btDays`)
                    assert.strictEqual(data.summary.timeOhlcStart, '2025-03-09T02:30:00')
                    assert.strictEqual(data.summary.timeOhlcEnd, '2025-03-11T02:00:00')
                }
            }
        })

    }

    it('UTC、Asia/Taipei、America/New_York之求解結果與策略檔逐字相同', function() {
        //鑑別前提: 兩種時間口徑之執行皆有檔
        assert.deepStrictEqual(res.UTC.runs.map((r) => r.tag), ['open', 'span'])
        for (let tz of ['Asia/Taipei', 'America/New_York']) {
            assert.deepStrictEqual(res[tz].runs, res.UTC.runs, `${tz} 與 UTC 不同`)
        }
    })

})
