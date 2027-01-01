import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'
import { fileURLToPath } from 'url'
import estimPicks from '../src/estimPicks.mjs'
import dataProvide from 'w-data-tdprovide/src/WDataTdprovide.mjs'
import ott from 'w-trade-backtest/src/ott.mjs'
import { buildFdTmp, buildFdData, name, symbol, interval } from './unit-setup.mjs'


//規格來源: 規則帳本WS-FW-02, README〈Breaking changes〉(after 2.0.101): fdData、fdOhlc、fdParam之相對路徑於呼叫當時定案, 求解途中切換工作目錄者策略檔仍寫入呼叫當時所指之資料夾
//  切換之案以子行程(tools/chdirRun.mjs)執行: 甲夾與乙夾有同名而內容不同之序列檔, 乙夾另有同名之策略資料夾


let fdTmp = buildFdTmp('pathAtCall')
let fpRun = fileURLToPath(new URL('./tools/chdirRun.mjs', import.meta.url))
let key = 'btc_4hr_ma_1day'


//readTree, 資料夾內全部檔案與內容
let readTree = (fd) => fs.readdirSync(fd, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => path.join(d.parentPath, d.name))
    .sort()
    .map((fp) => [path.relative(fd, fp), fs.readFileSync(fp, 'utf8')])


//readResult, 求解所得之策略檔(檔名與內容), 去掉求解與回測之時刻(隨執行而異)
let readResult = (fd) => fs.existsSync(fd) ? readTree(fd).map(([fn, c]) => [fn, JSON.stringify(JSON.parse(c), (k, v) => ['timeSolved', 'timeTest'].includes(k) ? undefined : v)]) : []


describe('pathAtCall', function() {

    let iCase = 0
    let mk = () => {
        iCase++
        let A = path.join(fdTmp, String(iCase), 'A')
        let B = path.join(fdTmp, String(iCase), 'B')
        buildFdData(A, '.', [key], { n: 60 })
        buildFdData(B, '.', [key], { n: 60, start: 500 })
        fs.mkdirSync(path.join(B, 'strategy'))
        return { A, B }
    }
    let run = (entry, form, when) => {
        let { A, B } = mk()
        let pre = readTree(B)
        let c = spawnSync(process.execPath, [fpRun, entry, A, B, form, when], { encoding: 'utf8', windowsHide: true, timeout: 120000 })
        assert.equal(c.status, 0, c.stderr)
        assert.deepEqual(JSON.parse(c.stdout.trim().split('\n').pop()), { err: '', moved: when !== 'none' })
        assert.deepEqual(readTree(B), pre)
        return readResult(path.join(A, 'strategy'))
    }

    after(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    })

    for (let entry of ['estimKeys', 'estimPicks', 'estimComps', 'estimFinder']) {
        it(`${entry}: 求解途中切換工作目錄者, 策略檔仍寫入呼叫當時所指之資料夾, 內容與不切換者、給絕對路徑者相同, 乙夾不變`, function() {
            let want = run(entry, 'rel', 'none')
            assert.ok(want.length > 0)
            for (let when of ['call', 'eval', ...(entry === 'estimKeys' ? [] : ['filter'])]) {
                assert.deepEqual(run(entry, 'rel', when), want, when)
            }
            assert.deepEqual(run(entry, 'abs', 'eval'), want, 'abs')
        })
    }

    it('estimPicks給opt.provideData者, 列舉指標key仍讀fdParam, 該提供者只用於取序列; fdParam無效時照樣reject', async function() {
        let d = buildFdData(fdTmp, 'pv', [key], { n: 60 })
        let calls = []
        let pv0 = dataProvide(d.fdOhlc, d.fdParam)
        let provideData = {
            getKeysParam: () => {
                calls.push('getKeysParam')
                return ['other']
            },
            buildGetTimeSeriesByTimeRange: (...a) => {
                calls.push('build')
                return pv0.buildGetTimeSeriesByTimeRange(...a)
            },
        }
        let got = null
        let call = (fdParam) => estimPicks(ott, name, symbol, interval, d.fdOhlc, fdParam, d.timeStart, d.timeEnd, 'long', (o) => {
            got = o
            return [key]
        }, d.fdData, { provideData, thsTp: [3], thsSl: [2], NPop: 4, NContiguous: 1 })
        await call(d.fdParam)
        assert.deepEqual([got.keysNorm, calls], [[key], ['build']])

        calls.length = 0
        got = null
        await assert.rejects(call(path.join(fdTmp, 'pv', 'none')))
        assert.deepEqual([got, calls], [null, []])
    })

})
