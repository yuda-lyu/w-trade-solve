//策略資料夾與策略檔之測試共用工具(unit-estimKeysWriteFail、unit-estimKeysRefuse、unit-readStrategies引用); 本檔不帶.test.中綴, 不會被mocha當測試檔抓取

import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'


//optQuick, 三門檻放寬且縮小求解量(替身核心之各次結果皆可入庫, 首次評估即寫檔)
let optQuick = {
    thNumTrade: 1,
    thRWin: 0,
    thREquivalentCumuProfitOrLossFinalNormYear: -1e9,
    thsTp: [3],
    thsSl: [2],
    Np: 8,
    Ng: 3,
    Nl: 3,
    Ns: 8,
    Ni: 20,
    Na: 8,
    NContiguous: 3,
    UseRepeat: false,
    UseImmigration: false,
}


//stub, 替身核心: 交易次數固定(故tkid固定, 同一資料夾內恆為同一檔), rEq指定最終等效年化盈虧, extra併入summary
let stub = (rEq = '20.00%', extra = {}) => async () => ({ summary: { numTrade: 30, rWin: '60.00%', uEquityFinal: 1200, rEquivalentCumuProfitOrLossFinalNormYear: rEq, ...extra } })


//capped, 替身核心之評估次數上限: 錯誤若未傳出(求解續跑), 儘快以其他錯誤結束, 不使每次評估各耗盡一輪改名重試(約2.75秒)
let capped = (core, n = 3) => {
    let k = 0
    return async (arg) => {
        k++
        if (k > n) {
            throw new Error('evaluation cap reached')
        }
        return core(arg)
    }
}


//isUnder, 路徑p是否為fd本身或其下
let isUnder = (p, fd) => {
    let a = path.resolve(String(p)).toLowerCase()
    let b = path.resolve(fd).toLowerCase()
    return a === b || a.startsWith(b + path.sep)
}


//withFs, 暫時以替身取代fs之函數(wsemi之fs函數於呼叫時取用同一物件), 結束後還原
let withFs = async (patches, fn) => {
    let orig = {}
    for (let k of Object.keys(patches)) {
        orig[k] = fs[k]
        fs[k] = patches[k](orig[k])
    }
    try {
        return await fn()
    }
    finally {
        for (let k of Object.keys(orig)) {
            fs[k] = orig[k]
        }
    }
}


//sysErr, 系統錯誤(帶code), 訊息帶路徑以驗不外洩
let sysErr = (code, p) => Object.assign(new Error(`${code}: operation failed, open '${p}'`), { code })


//failAt, 供withFs之替身: 對路徑fp之第nths次呼叫(1起; 未給為每次)擲出系統錯誤code, 其餘委派原函數; st.hits記錄擲出次數, st.calls記錄對該路徑之呼叫次數, 供斷言注入確實命中
let failAt = (fp, code, st, nths = null) => (orig) => {
    st.hits = 0
    st.calls = 0
    return (p, ...args) => {
        if (typeof p === 'string' && path.resolve(p).toLowerCase() === path.resolve(fp).toLowerCase()) {
            st.calls++
            if (nths === null || nths.includes(st.calls)) {
                st.hits++
                throw sysErr(code, p)
            }
        }
        return orig(p, ...args)
    }
}


//rejectsFixed, 斷言以固定訊息與code拒絕(codes為允許之code, undefined代表不得有code)
let rejectsFixed = async (pm, msg, codes, tag = '') => {
    let err = null
    try {
        await pm
    }
    catch (e) {
        err = e
    }
    assert.ok(err !== null, `${tag} 應reject`)
    assert.strictEqual(err.message, msg, `${tag} message`)
    let list = Array.isArray(codes) ? codes : [codes]
    assert.ok(list.includes(err.code), `${tag} code=${err.code}`)
}


//listAll, 資料夾內全部項目(含暫存檔)
let listAll = (fd) => fs.readdirSync(fd).sort()


//holdFile, 起子行程持有檔案(test/tools/holdFileRun.mjs), mode為'shared'(一般openSync)或'exclusive'(Windows獨占, 他行程讀取得EBUSY); 回傳release函數
let holdFile = async (fp, mode) => {
    let c = spawn(process.execPath, [path.resolve('./test/tools/holdFileRun.mjs'), fp, mode], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let done = new Promise((resolve) => c.once('exit', resolve))
    await new Promise((resolve, reject) => {
        c.stdout.once('data', resolve)
        c.once('exit', (code) => reject(new Error(`holder exited before holding: ${code}`)))
    })
    return async () => {
        c.stdin.end('release')
        await done
    }
}


export {
    optQuick,
    stub,
    capped,
    isUnder,
    withFs,
    sysErr,
    failAt,
    rejectsFixed,
    listAll,
    holdFile
}
