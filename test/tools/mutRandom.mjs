//opt.random(WS-RD-01 ~ 04)之變異驗證(工具, 不是測試檔, 不入全套): 於鏡像根(複本, 不動repo)逐項植入單點缺陷, 跑unit-estimFinderRandom, 看是否轉紅
//  node test/tools/mutRandom.mjs <鏡像根> [id,id,...]    以套件根為工作目錄; 鏡像根須在套件根之下(如./tmp/<案名>/mut, 使相依沿用本套件之node_modules)且不存在或為空, 由本工具複製src與所需測試檔而成(不建目錄連結)
//  每項: 錨點須恰出現1次(否則報ANCHOR_FAIL, 不略過); 先node --check(語法錯誤列為未判定); 單案逾時120秒; 判殺看失敗之案名與訊息; 未改之基準須全綠, 每項後鏡像根還原, 結束後再跑一次基準
//  變異表(R01 ~ R18 + S1 ~ S22)之錨點寫死於本檔: 改動src/_random.mjs、estimFinder.mjs、estimComps.mjs之相關行後須重跑全部變異(錨點消失者報ANCHOR_FAIL); S13為等價變異(lodash sample與randIntOf同式同取值次數), 預期SURVIVED
import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'

let [fdRootArg, idsArg] = process.argv.slice(2)
let fdRoot = path.resolve(fdRootArg)
let fdRepo = path.resolve('.')
let want = idsArg ? idsArg.split(',') : null
let mocha = path.resolve(fdRepo, 'node_modules/mocha/bin/mocha.js')

let RAND = `src/_random.mjs`
let FIND = `src/estimFinder.mjs`
let COMP = `src/estimComps.mjs`
let CHK = `let random = chkRandom(get(opt, 'random', null))`

//muts: id -> { desc, edits: [{ file, from, to }] }
let muts = [
    //---- 建議檔列之18項 ----
    { id: 'R01', desc: 'chkRandom收非函數', edits: [{ file: RAND, from: `if (!isfun(random)) {`, to: `if (false) {` }] },
    { id: 'R02', desc: '假值當未給', edits: [{ file: RAND, from: `if (random === undefined || random === null) {`, to: `if (!random) {` }] },
    { id: 'R03', desc: '只有一個候選仍取值', edits: [{ file: RAND, from: `if (lo === hi) {`, to: `if (false) {` }] },
    { id: 'R04', desc: '不鉗制', edits: [{ file: RAND, from: `if (r > hi) {`, to: `if (false) {` }] },
    { id: 'R05', desc: 'Fisher-Yates每步自全體取', edits: [{ file: RAND, from: `let j = i + randIntOf(random, 0, m - 1 - i)`, to: `let j = randIntOf(random, 0, m - 1)` }] },
    { id: 'R06', desc: '個數超過候選不截', edits: [{ file: RAND, from: `let k = Math.min(n, m)`, to: `let k = n` }] },
    { id: 'R07', desc: '取整改四捨五入', edits: [{ file: RAND, from: `Math.floor(random() * (hi - lo + 1) + lo)`, to: `Math.round(random() * (hi - lo) + lo)` }] },
    { id: 'R08', desc: '給了時方向仍經Math.random', edits: [{ file: FIND, from: 'mode = random() < 0.5 ? `long` : `short` //給了', to: 'mode = Math.random() < 0.5 ? `long` : `short` //給了' }] },
    { id: 'R09', desc: '界線0.5歸long', edits: [{ file: FIND, from: 'mode = random() < 0.5 ?', to: 'mode = random() <= 0.5 ?' }] },
    { id: 'R10', desc: '組成仍經sample', edits: [{ file: FIND, from: `comps = compsAll[randIntOf(random, 0, compsAll.length - 1)]`, to: `comps = sample(compsAll)` }] },
    { id: 'R11', desc: '組成上界少1', edits: [{ file: FIND, from: `compsAll.length - 1)]`, to: `compsAll.length - 2)]` }] },
    { id: 'R12', desc: '方向多取一次', edits: [{ file: FIND, from: 'mode = random() < 0.5 ?', to: 'mode = (random(), random()) < 0.5 ?' }] },
    { id: 'R13', desc: 'estimFinder只檢不用', edits: [{ file: FIND, from: CHK, to: `chkRandom(get(opt, 'random', null)); let random = null` }] },
    { id: 'R14', desc: 'estimFinder不檢(留待estimComps)', edits: [{ file: FIND, from: CHK, to: `let random = null` }] },
    { id: 'R15', desc: '挑key仍經randomIntsNdpRange', edits: [{ file: COMP, from: `random !== null ? randIntsNdpOf(random, 0, up, n)`, to: `false ? randIntsNdpOf(random, 0, up, n)` }] },
    { id: 'R16', desc: 'estimComps不檢', edits: [{ file: COMP, from: CHK, to: `let random = null` }] },
    { id: 'R17', desc: '不把random交給最佳化函數', edits: [{ file: COMP, from: `fdData, opt)\n\n}`, to: `fdData, { ...opt, random: undefined })\n\n}` }] },
    { id: 'R18', desc: '挑出之key依索引排序', edits: [{ file: RAND, from: `return a.slice(0, k)`, to: `return a.slice(0, k).sort((x, y) => x - y)` }] },
    //---- 自行植入(建議檔未列) ----
    {
        id: 'S1',
        desc: 'estimComps之chkRandom移到載入數據之後(挑key時才檢)',
        edits: [
            { file: COMP, from: CHK, to: `let randomRaw = get(opt, 'random', null)` },
            { file: COMP, from: `let pkn = (arr, n) => {`, to: `let pkn = (arr, n) => {\n        let random = chkRandom(randomRaw)` },
        ],
    },
    {
        id: 'S2',
        desc: '挑key之類別取值次序對調(指數類先於一般類取值, 輸出次序不變)',
        edits: [
            { file: COMP, from: `let keys = []\n        if (cs[0] >= 1) {`, to: `let keys = []\n        let ki = cs[1] >= 1 ? pkn(keysIndex, cs[1]) : []\n        if (cs[0] >= 1) {` },
            { file: COMP, from: `...pkn(keysIndex, cs[1]),`, to: `...ki,` },
        ],
    },
    {
        id: 'S3',
        desc: '交給最佳化函數之random被包一層而首次多耗一個值',
        edits: [{ file: COMP, from: `fdData, opt)\n\n}`, to: `fdData, random === null ? opt : { ...opt, random: (() => { let f = true; return () => { if (f) { f = false; random() } return random() } })() })\n\n}` }],
    },
    {
        id: 'S4',
        desc: 'estimComps之chkRandom移到chkFdData之前',
        edits: [
            { file: COMP, from: `chkFdData(fdData)\n\n    //random`, to: `${CHK}\n    chkFdData(fdData)\n\n    //random` },
            { file: COMP, from: `    //random, 給了須為函數(未給為null, 給了而非函數即throw, 先於任何取值、建夾與載入數據)\n    ${CHK}\n`, to: `` },
        ],
    },
    {
        id: 'S5',
        desc: 'estimFinder之chkRandom移到chkFdData之前',
        edits: [
            { file: FIND, from: `chkFdData(fdData)\n\n    //random`, to: `${CHK}\n    chkFdData(fdData)\n\n    //random` },
            { file: FIND, from: `    //random, 給了須為函數(未給為null, 給了而非函數即throw, 先於任何取值、建夾與載入數據)\n    ${CHK}\n`, to: `` },
        ],
    },
    { id: 'S6', desc: '檢測訊息帶值', edits: [{ file: RAND, from: `'invalid opt.random: must be a function'`, to: '`invalid opt.random: must be a function[$' + '{String(random)}]`' }] },
    { id: 'S7', desc: 'null視為無效(只undefined為未給)', edits: [{ file: RAND, from: `if (random === undefined || random === null) {`, to: `if (random === undefined) {` }] },
    { id: 'S8', desc: '方向long與short互換', edits: [{ file: FIND, from: 'mode = random() < 0.5 ? `long` : `short` //給了', to: 'mode = random() < 0.5 ? `short` : `long` //給了' }] },
    {
        id: 'S9',
        desc: '已給mode時仍先取一次值(方向取值不看opt.mode)',
        edits: [{ file: FIND, from: `let mode = ''\n    if (isGiven(useMode)) {`, to: `let mode = ''\n    if (random !== null) {\n        random()\n    }\n    if (isGiven(useMode)) {` }],
    },
    {
        id: 'S10',
        desc: '已給comps時仍先取一次值(組成取值不看opt.comps)',
        edits: [{ file: FIND, from: `let comps = ''\n    if (isGiven(useComps)) {`, to: `let comps = ''\n    if (random !== null) {\n        random()\n    }\n    if (isGiven(useComps)) {` }],
    },
    { id: 'S11', desc: '未給時方向多取一次Math.random', edits: [{ file: FIND, from: 'mode = Math.random() < 0.5 ?', to: 'mode = (Math.random(), Math.random()) < 0.5 ?' }] },
    { id: 'S12', desc: '未給時挑key改經randIntsNdpOf(Math.random)', edits: [{ file: COMP, from: `: randomIntsNdpRange(0, up, n)`, to: `: randIntsNdpOf(Math.random, 0, up, n)` }] },
    { id: 'S13', desc: '未給時組成改經randIntOf(Math.random, 0, 17)(預期等價: lodash sample同式同取值次數)', edits: [{ file: FIND, from: `comps = sample(compsAll)`, to: `comps = compsAll[randIntOf(Math.random, 0, compsAll.length - 1)]` }] },
    { id: 'S14', desc: '未給時組成前多取一次Math.random', edits: [{ file: FIND, from: `comps = sample(compsAll)`, to: `comps = (Math.random(), sample(compsAll))` }] },
    {
        id: 'S15',
        desc: 'randIntsNdpOf拿掉lo大於hi之throw(候選為0個時回空陣列)',
        edits: [{ file: RAND, from: `if (lo > hi) {\n        throw new Error('invalid vstart: must be <= vend')\n    }\n    let m = hi - lo + 1`, to: `let m = hi - lo + 1` }],
    },
    {
        id: 'S16',
        desc: 'randIntsNdpOf各步取整改四捨五入(保留末步不取值)',
        edits: [{ file: RAND, from: `let j = i + randIntOf(random, 0, m - 1 - i)`, to: `let j = i + (m - 1 - i === 0 ? 0 : Math.round(random() * (m - 1 - i)))` }],
    },
    {
        id: 'S17',
        desc: '已給mode時組成改經sample(組成取值看opt.mode)',
        edits: [{ file: FIND, from: `else if (random !== null) {\n        comps = compsAll[`, to: `else if (random !== null && !isestr(useMode)) {\n        comps = compsAll[` }],
    },
    { id: 'S18', desc: 'estimFinder組成取整改四捨五入', edits: [{ file: FIND, from: `comps = compsAll[randIntOf(random, 0, compsAll.length - 1)]`, to: `comps = compsAll[Math.round(random() * (compsAll.length - 1))]` }] },
    { id: 'S19', desc: 'estimFinder組成取整不鉗制', edits: [{ file: FIND, from: `comps = compsAll[randIntOf(random, 0, compsAll.length - 1)]`, to: `comps = compsAll[Math.floor(random() * compsAll.length)]` }] },
    {
        id: 'S20',
        desc: '成交量類先於一般類取值(輸出次序不變)',
        edits: [
            { file: COMP, from: `let keys = []\n        if (cs[0] >= 1) {`, to: `let keys = []\n        let kv = cs[2] >= 1 ? pkn(keysVolumn, cs[2]) : []\n        if (cs[0] >= 1) {` },
            { file: COMP, from: `...pkn(keysVolumn, cs[2]),`, to: `...kv,` },
        ],
    },
    { id: 'S21', desc: '未給時挑key之後多取一次Math.random', edits: [{ file: COMP, from: `: randomIntsNdpRange(0, up, n)`, to: `: ((x) => { Math.random(); return x })(randomIntsNdpRange(0, up, n))` }] },
    { id: 'S22', desc: '給了時組成改經lodash sample(不經random)', edits: [{ file: FIND, from: `comps = compsAll[randIntOf(random, 0, compsAll.length - 1)]`, to: `comps = sample(compsAll)` }] },
]

//準備鏡像根
let prepare = () => {
    //鏡像根須在套件根之下(相依沿用本套件之node_modules)、不是套件根本身、不存在或為空(不覆寫, 不刪除既有內容)
    let rel = path.relative(fdRepo, fdRoot)
    if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
        console.log(`鏡像根須在套件根之下且不是套件根: ${fdRoot}`)
        process.exit(2)
    }
    if (fs.existsSync(fdRoot) && fs.readdirSync(fdRoot).length > 0) {
        console.log(`鏡像根非空, 不覆寫: ${fdRoot}`)
        process.exit(2)
    }
    fs.mkdirSync(path.resolve(fdRoot, 'src'), { recursive: true })
    fs.mkdirSync(path.resolve(fdRoot, 'test'), { recursive: true })
    for (let f of fs.readdirSync(path.resolve(fdRepo, 'src'))) {
        fs.copyFileSync(path.resolve(fdRepo, 'src', f), path.resolve(fdRoot, 'src', f))
    }
    for (let f of ['unit-setup.mjs', 'unit-estimFinderRandom.test.mjs']) {
        fs.copyFileSync(path.resolve(fdRepo, 'test', f), path.resolve(fdRoot, 'test', f))
    }
    fs.mkdirSync(path.resolve(fdRoot, 'test', 'tools'), { recursive: true })
    for (let f of ['strategyFs.mjs', 'unsetRandomPreload.mjs', 'unsetRandomRun.mjs']) {
        fs.copyFileSync(path.resolve(fdRepo, 'test', 'tools', f), path.resolve(fdRoot, 'test', 'tools', f))
    }
    fs.copyFileSync(path.resolve(fdRepo, 'package.json'), path.resolve(fdRoot, 'package.json'))
}

let runMocha = (tag) => {
    let fpOut = path.resolve(fdRoot, `out-${tag}.json`)
    let r = spawnSync(process.execPath, [mocha, '--no-parallel', 'test/unit-estimFinderRandom.test.mjs', '--timeout', '60000', '--reporter', 'json', '--reporter-option', `output=${fpOut}`], { cwd: fdRoot, windowsHide: true, timeout: 120000, encoding: 'utf8' })
    let j = null
    try {
        j = JSON.parse(fs.readFileSync(fpOut, 'utf8'))
    }
    catch (err) {
        j = null
    }
    return { r, j }
}

prepare()

//基準
let base = runMocha('base')
let nb = base.j ? base.j.stats : null
console.log(`基準(未改): passes=${nb ? nb.passes : '?'} failures=${nb ? nb.failures : '?'} pending=${nb ? nb.pending : '?'}`)
if (!nb || nb.failures !== 0 || nb.passes < 1) {
    console.log('基準非全綠(或0案), 整批不可信, 中止')
    process.exit(2)
}
const N_BASE = nb.passes

let results = []
for (let m of muts) {
    if (want && !want.includes(m.id)) {
        continue
    }
    //還原本項涉及之檔
    let files = [...new Set(m.edits.map((e) => e.file))]
    let orig = {}
    for (let f of files) {
        orig[f] = fs.readFileSync(path.resolve(fdRoot, f), 'utf8')
    }
    let res = { id: m.id, desc: m.desc }
    try {
        let cur = { ...orig }
        for (let e of m.edits) {
            let crlf = cur[e.file].includes('\r\n')
            let from = crlf ? e.from.replace(/\n/g, '\r\n') : e.from
            let to = crlf ? e.to.replace(/\n/g, '\r\n') : e.to
            let n = cur[e.file].split(from).length - 1
            if (n !== 1) {
                throw new Error(`ANCHOR_FAIL(${n}次): ${e.file} :: ${e.from.slice(0, 60)}`)
            }
            cur[e.file] = cur[e.file].replace(from, () => to)
        }
        for (let f of files) {
            fs.writeFileSync(path.resolve(fdRoot, f), cur[f], 'utf8')
            let c = spawnSync(process.execPath, ['--check', path.resolve(fdRoot, f)], { encoding: 'utf8', windowsHide: true })
            if (c.status !== 0) {
                throw new Error(`SYNTAX(未判定): ${f} ${String(c.stderr).split('\n')[0]}`)
            }
        }
        let { r, j } = runMocha(m.id)
        if (!j) {
            res.verdict = 'UNJUDGED'
            res.note = `無JSON輸出 status=${r.status} ${String(r.stderr).slice(0, 200)}`
        }
        else {
            let total = j.stats.passes + j.stats.failures
            res.passes = j.stats.passes
            res.failures = j.stats.failures
            res.failed = j.failures.map((x) => ({ title: x.title.slice(0, 50), msg: String(x.err.message || '').split('\n')[0].slice(0, 110) }))
            if (total === 0) {
                res.verdict = 'UNJUDGED'
                res.note = '0案'
            }
            else if (j.stats.failures > 0) {
                //判殺: 失敗訊息含SyntaxError/載入失敗者列未判定
                let crash = j.failures.every((x) => /SyntaxError|Cannot find module|ERR_MODULE_NOT_FOUND|does not provide an export/.test(String(x.err.message || '')))
                res.verdict = crash ? 'UNJUDGED' : 'KILLED'
            }
            else {
                res.verdict = 'SURVIVED'
            }
        }
    }
    catch (err) {
        res.verdict = String(err.message).startsWith('SYNTAX') ? 'UNJUDGED' : 'ERROR'
        res.note = err.message
    }
    finally {
        for (let f of files) {
            fs.writeFileSync(path.resolve(fdRoot, f), orig[f], 'utf8')
        }
    }
    results.push(res)
    console.log(`${res.id} ${res.verdict} ${res.desc} | 紅${res.failures ?? '-'}案 ${res.failed ? res.failed.slice(0, 2).map((x) => x.title).join(' / ') : (res.note || '')}`)
}

//最終: 還原後再跑一次基準, 確認鏡像根已還原
let after = runMocha('after')
console.log(`還原後基準: passes=${after.j ? after.j.stats.passes : '?'} failures=${after.j ? after.j.stats.failures : '?'}`)
fs.writeFileSync(path.resolve(fdRoot, 'results.json'), JSON.stringify(results, null, 2), 'utf8')
let surv = results.filter((x) => x.verdict !== 'KILLED')
console.log(`變異 ${results.length} 項: KILLED ${results.filter((x) => x.verdict === 'KILLED').length}, 非KILLED ${surv.length}: ${surv.map((x) => `${x.id}:${x.verdict}`).join(', ')}`)

//離開碼: 0=除預期等價者外皆KILLED且鏡像根已還原, 1=有存活或未判定, 2=鏡像根未還原
const EQUIV = ['S13']
let unexpected = surv.filter((x) => !EQUIV.includes(x.id))
if (!after.j || after.j.stats.failures !== 0 || after.j.stats.passes !== N_BASE) {
    console.log('鏡像根未還原(還原後基準非全綠), 本批結果不可信')
    process.exit(2)
}
process.exit(unexpected.length === 0 ? 0 : 1)
