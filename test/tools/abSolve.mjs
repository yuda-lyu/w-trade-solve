//求解結果之前後對拍(工具, 不是測試檔, 不入全套): 以兩份src各跑同一組情境(test/tools/abSolveSide.mjs), 比回傳值、日誌與整個輸出樹(檔名清單與每檔內容; 只把solve.timeSolved、summary.timeTest之值換成同一佔位字串)
//  node test/tools/abSolve.mjs <舊src夾> <新src夾> <工作夾> [--provide] [--selftest] [--scenes a,b]
//    --provide   另以新src、各呼叫皆給同一opt.provideData之第三側, 與新src(未給)比對
//    --selftest  以新src之輸出植入差異(多一檔、少一檔、改一個數字、改一行日誌)驗比對器皆判不同, 另以只改時刻欄之負對照驗判相同
//  各側依序於<工作夾>/run執行(路徑相同, 日誌內之路徑方可比), 結束後改名為<工作夾>/side-<名>; 工作夾須不存在或為空
//  單一情境逾時30秒即終止; 工作夾總量逾200MB即中止
//  離開碼: 0相同(且自驗通過), 1有差異或自驗失敗, 2執行失敗
import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { fileURLToPath } from 'url'
import { buildFdData } from '../unit-setup.mjs'

let args = process.argv.slice(2)
let flags = args.filter((a) => a.startsWith('--'))
let iScenes = args.indexOf('--scenes')
let pos = args.filter((a, i) => !a.startsWith('--') && !(iScenes >= 0 && i === iScenes + 1))
let [fdOld, fdNew, fdWork] = pos.map((p) => path.resolve(p))
let scenes = iScenes >= 0 ? args[iScenes + 1].split(',') : ['rga-default', 'rga-fast-rerun', 'de-grid', 'pso-unit-span', 'twice-then-basis', 'rename-rerun', 'aco-k3', 'finder', 'finder-norandom', 'rga-nolog']
let fdTools = path.dirname(fileURLToPath(import.meta.url))
const TIMEOUT_MS = 30000
const LIMIT_BYTES = 200 * 1024 * 1024

if (fs.existsSync(fdWork) && fs.readdirSync(fdWork).length > 0) {
    console.log(`工作夾非空, 不覆寫: ${fdWork}`)
    process.exit(2)
}
fs.mkdirSync(fdWork, { recursive: true })

//walk, 列出fd下全部檔之相對路徑(正斜線), 排序
let walk = (fd, rel = '') => {
    let r = []
    for (let e of fs.readdirSync(path.resolve(fd, rel), { withFileTypes: true })) {
        let p = rel === '' ? e.name : `${rel}/${e.name}`
        if (e.isDirectory()) {
            r.push(`${p}/`)
            r.push(...walk(fd, p))
        }
        else {
            r.push(p)
        }
    }
    return r.sort()
}

let sizeOf = (fd) => {
    try {
        return walk(fd).filter((p) => !p.endsWith('/')).reduce((s, p) => s + fs.statSync(path.resolve(fd, p)).size, 0)
    }
    catch (err) {
        return 0 //寫入中之暫存檔改名等, 下次再量
    }
}

//runScene, 子行程執行一情境, 逾時或超量即終止
let runScene = (fdSrc, scene, provide) => new Promise((resolve, reject) => {
    let a = [path.resolve(fdTools, 'abSolveSide.mjs'), fdSrc, path.resolve(fdWork, 'run'), path.resolve(fdWork, 'data'), scene]
    if (provide) {
        a.push('provide')
    }
    let t0 = Date.now()
    let c = spawn(process.execPath, a, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    c.stdout.on('data', (d) => {
        out += d
    })
    c.stderr.on('data', (d) => {
        out += d
    })
    let why = ''
    let timer = setTimeout(() => {
        why = `逾時${TIMEOUT_MS}ms`
        c.kill()
    }, TIMEOUT_MS)
    let watch = setInterval(() => {
        if (sizeOf(fdWork) > LIMIT_BYTES) {
            why = '工作夾逾200MB'
            c.kill()
        }
    }, 1000)
    c.on('close', (code) => {
        clearTimeout(timer)
        clearInterval(watch)
        if (code !== 0 || why) {
            reject(new Error(`${scene}: 失敗 code=${code} ${why}\n${out.slice(0, 1500)}`))
            return
        }
        resolve({ ms: Date.now() - t0 })
    })
})

//runSide, 依序跑全部情境於run夾, 完成後改名; 回傳各情境之統計
let runSide = async (name, fdSrc, provide = false) => {
    let fdRun = path.resolve(fdWork, 'run')
    fs.mkdirSync(fdRun)
    let stats = {}
    for (let s of scenes) {
        let r = await runScene(fdSrc, s, provide)
        let fpStats = path.resolve(fdWork, `stats-${s}.json`)
        stats[s] = { ...JSON.parse(fs.readFileSync(fpStats, 'utf8')), ms: r.ms }
        fs.rmSync(fpStats)
    }
    fs.renameSync(fdRun, path.resolve(fdWork, `side-${name}`))
    return stats
}

//readNorm, 讀檔並把兩個時刻欄之值換成佔位字串, 回傳{text, n(置換次數)}
let readNorm = (fp) => {
    let n = 0
    let text = fs.readFileSync(fp, 'utf8').replace(/("(?:timeSolved|timeTest)": ")[^"]*(")/g, (m, a, b) => {
        n++
        return `${a}<T>${b}`
    })
    return { text, n }
}

//compare, 比兩個輸出樹, 回傳{diffs, files, masked}
let compare = (fdA, fdB) => {
    let a = walk(fdA)
    let b = walk(fdB)
    let diffs = []
    let sb = new Set(b)
    let sa = new Set(a)
    for (let p of a) {
        if (!sb.has(p)) {
            diffs.push(`只在舊: ${p}`)
        }
    }
    for (let p of b) {
        if (!sa.has(p)) {
            diffs.push(`只在新: ${p}`)
        }
    }
    let files = 0
    let masked = 0
    for (let p of a) {
        if (p.endsWith('/') || !sb.has(p)) {
            continue
        }
        files++
        let ra = readNorm(path.resolve(fdA, p))
        let rb = readNorm(path.resolve(fdB, p))
        masked += rb.n
        if (ra.text !== rb.text || ra.n !== rb.n) {
            let la = ra.text.split('\n')
            let lb = rb.text.split('\n')
            let i = 0
            while (i < Math.max(la.length, lb.length) && la[i] === lb[i]) {
                i++
            }
            diffs.push(`內容不同: ${p} 首異行${i + 1}: ${String(la[i]).slice(0, 160)} | ${String(lb[i]).slice(0, 160)}`)
        }
    }
    return { diffs, files, masked }
}

//selftest, 植入差異以驗比對器
let selftest = (fdSide) => {
    let res = []
    let strategies = walk(fdSide).filter((p) => /\/st\/[^/]+\.json$/.test(p))
    let logs = walk(fdSide).filter((p) => p.endsWith('/log.txt') && fs.statSync(path.resolve(fdSide, p)).size > 0)
    let probe = (tag, wantDiff, mutate) => {
        let fd = path.resolve(fdWork, `selftest-${tag}`)
        fs.cpSync(fdSide, fd, { recursive: true })
        mutate(fd)
        let r = compare(fdSide, fd)
        res.push({ tag, ok: wantDiff ? r.diffs.length > 0 : r.diffs.length === 0, diffs: r.diffs.length })
        fs.rmSync(fd, { recursive: true, force: true })
    }
    probe('extra-file', true, (fd) => fs.writeFileSync(path.resolve(fd, path.dirname(strategies[0]), 'long_1_0000000000000000.json'), '{}', 'utf8'))
    probe('missing-file', true, (fd) => fs.rmSync(path.resolve(fd, strategies[0])))
    probe('one-number', true, (fd) => {
        let fp = path.resolve(fd, strategies[0])
        let t = fs.readFileSync(fp, 'utf8')
        let u = t.replace(/("numTrade": )(\d+)/, (m, a, n) => `${a}${Number(n) + 1}`)
        if (u === t) {
            throw new Error('selftest: 找不到可改之數字')
        }
        fs.writeFileSync(fp, u, 'utf8')
    })
    probe('one-log-line', true, (fd) => fs.appendFileSync(path.resolve(fd, logs[0]), '\nx', 'utf8'))
    probe('only-times(負對照)', false, (fd) => {
        let fp = path.resolve(fd, strategies[0])
        let t = fs.readFileSync(fp, 'utf8')
        let u = t.replace(/("(?:timeSolved|timeTest)": ")[^"]*(")/g, '$11999-01-01T00:00:00$2')
        if (u === t) {
            throw new Error('selftest: 找不到時刻欄')
        }
        fs.writeFileSync(fp, u, 'utf8')
    })
    return res
}

let code = 0
try {
    //指標key: estimFinder之組成至多4個一般、2個index_、1個_vbs_
    let d = buildFdData(fdWork, 'data', ['btc_4hr_ma_1day', 'btc_4hr_ma_2day', 'btc_4hr_ma_3day', 'btc_4hr_ma_4day', 'index_btc_4hr_rsi_1day', 'index_btc_4hr_rsi_2day', 'btc_4hr_vbs_1day'], { n: 60 })
    fs.rmSync(d.fdData, { recursive: true, force: true }) //buildFdData另建之空策略夾不用
    let sOld = await runSide('old', fdOld)
    let sNew = await runSide('new', fdNew)
    let r = compare(path.resolve(fdWork, 'side-old'), path.resolve(fdWork, 'side-new'))
    let nStrategy = walk(path.resolve(fdWork, 'side-new')).filter((p) => /\/st\/[^/]+\.json$/.test(p)).length
    console.log(`old vs new: 情境${scenes.length}, 比對檔數${r.files}(其中策略檔${nStrategy}), 置換之時刻值${r.masked}處, 差異${r.diffs.length}`)
    r.diffs.slice(0, 20).forEach((x) => console.log(`  ${x}`))
    if (r.diffs.length > 0) {
        code = 1
    }
    for (let s of scenes) {
        console.log(`  stats ${s}: old ${JSON.stringify(sOld[s])} | new ${JSON.stringify(sNew[s])}`)
    }
    if (flags.includes('--provide')) {
        let sPv = await runSide('provide', fdNew, true)
        let rp = compare(path.resolve(fdWork, 'side-new'), path.resolve(fdWork, 'side-provide'))
        console.log(`new vs new+provideData: 比對檔數${rp.files}, 差異${rp.diffs.length}`)
        rp.diffs.slice(0, 20).forEach((x) => console.log(`  ${x}`))
        console.log(`  stats provide: ${JSON.stringify(sPv)}`)
        if (rp.diffs.length > 0) {
            code = 1
        }
    }
    if (flags.includes('--selftest')) {
        let rs = selftest(path.resolve(fdWork, 'side-new'))
        rs.forEach((x) => console.log(`selftest ${x.tag}: ${x.ok ? 'OK' : 'FAIL'} (差異${x.diffs})`))
        if (rs.some((x) => !x.ok)) {
            code = 1
        }
    }
}
catch (err) {
    console.log(err.message)
    code = 2
}
process.exit(code)
