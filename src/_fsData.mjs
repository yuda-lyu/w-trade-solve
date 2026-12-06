import fs from 'fs'
import path from 'path'
import get from 'lodash-es/get.js'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
import fsIsFolder from 'wsemi/src/fsIsFolder.mjs'
import fsReadJson from 'wsemi/src/fsReadJson.mjs'
import fsWriteTextAtomic from 'wsemi/src/fsWriteTextAtomic.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isnum from 'wsemi/src/isnum.mjs'
import isobj from 'wsemi/src/isobj.mjs'


//本檔為策略儲存資料夾之檢測與策略檔讀寫(內部用, 不入文件), 建夾、寫檔與覆寫前讀舊檔只在此處; 失敗一律throw固定訊息(不帶路徑與輸入值),
//  原錯誤為系統錯誤者其代碼設於err.code; 舊檔內容無法解讀者code為'E_PARSE'


//MSG_NUL, MSG_CREATE, MSG_READ, MSG_WRITE, 固定訊息
let MSG_NUL = 'invalid fdData: must not contain a NUL character'
let MSG_CREATE = 'invalid fdData: must allow creating the folder'
let MSG_READ = 'invalid fdData: must allow reading existing strategy files'
let MSG_WRITE = 'invalid fdData: must allow writing strategy files'


//RETRIES_RENAME, 改名取代既有策略檔遇占用類錯誤(Windows下目標檔被他行程開著, 即使只讀)之最大重試次數, 間隔依序50、100、…毫秒(wsemi fsWriteTextAtomic), 合計至多2.75秒
let RETRIES_RENAME = 10


//ptnTmpStrategy, 寫策略檔時之暫存檔名樣式`${策略檔名}.${pid}-${時間戳}-${隨機碼}.tmp`(wsemi fsWriteTextAtomic之命名), 供讀取端略過寫入中或殘留之暫存檔
let ptnTmpStrategy = /^(long|short)_\d+_[0-9a-f]{16}\.json\.\d+-[0-9a-z]+-[0-9a-z]*\.tmp$/


//isDirFollow, fd(跟隨連結後)是否為資料夾, 取不到狀態視為否
let isDirFollow = (fd) => {
    try {
        return fs.statSync(fd).isDirectory()
    }
    catch (err) {
        return false
    }
}


//chkNotLinkFolder, 策略夾fd本身為指向資料夾之連結(符號連結、junction、掛載點型)時throw: 跟隨連結後是資料夾而本身不是實體資料夾(wsemi之fsIsFolder不認連結);
//  先查跟隨後之狀態再查實體, 他行程同時建立之實體資料夾不誤判; 以path.resolve去尾端分隔字元(部分平台帶尾端分隔字元之路徑會跟隨連結); 只判定末段, 上層路徑經連結者不論
//  fd須為字串; name為訊息中之參數名
let chkNotLinkFolder = (fd, name) => {
    let p = path.resolve(fd)
    if (isDirFollow(p) && !fsIsFolder(p)) {
        throw new Error(`invalid ${name}: must not be a link to a folder`)
    }
}


//chkFdData, 各進入點之fdData檢測: 須為非空字串、不含NUL字元(含NUL之路徑無法建立)、且非指向資料夾之連結, 於載入數據與寫入之前拒收
let chkFdData = (fdData) => {
    if (!isestr(fdData)) {
        throw new Error(`invalid fdData[${fdData}]`)
    }
    if (fdData.includes('\0')) {
        throw new Error(MSG_NUL)
    }
    chkNotLinkFolder(fdData, 'fdData')
}


//ensureFdData, fdData(經path.resolve, 同寫檔之位置)不是實體資料夾時建立; 建不出即throw
//  建夾回報失敗但已是實體資料夾者(他行程同時建立)不算失敗; 進入點檢測之後才成為指向資料夾之連結者同chkFdData拒收
let ensureFdData = (fdData) => {
    let p = path.resolve(fdData)
    if (fsIsFolder(p)) {
        return
    }
    let r = fsCreateFolder(p)
    if (r.error && fsIsFolder(p)) {
        return
    }
    chkNotLinkFolder(p, 'fdData')
    chkFsResult(r, MSG_CREATE)
}


//errRead, 讀舊檔失敗之錯誤
let errRead = (code) => Object.assign(new Error(MSG_READ), { code })


//errStrategyOld, 舊策略檔之內容無法解讀(無法與新解比較)之錯誤, 呼叫端throw之而不覆寫
let errStrategyOld = () => errRead('E_PARSE')


//readStrategyOld, 讀取覆寫前之既有策略檔: 不存在(讀取回ENOENT)回null; 存在而讀不出策略內容(讀取失敗、非json、非物件)者throw, 使呼叫端不覆寫無法比較之既有策略
let readStrategyOld = (fpStrategy) => {

    let r = fsReadJson(fpStrategy) //回傳{success}或{error}, 解析失敗之error為SyntaxError
    if (get(r, 'error.code', '') === 'ENOENT') {
        return null
    }
    if (r.error instanceof SyntaxError) {
        throw errStrategyOld()
    }

    let data = null
    try {
        data = chkFsResult(r, MSG_READ)
    }
    catch (err) {
        throw errRead(err.code || 'E_READ') //一律帶code
    }

    if (!isobj(data)) {
        throw errStrategyOld()
    }

    return data
}


//chkRatioOld, 覆寫前比較所用之舊檔比例值(summary內如'31.25%'之字串)須可解讀: 空字串(無任何交易)或剔除'%'後為有效數字(同p2r之解讀), 否則throw
let chkRatioOld = (v) => {
    if (v === '') {
        return
    }
    if (!(typeof v === 'string' && v.includes('%') && isnum(v.replace('%', '')))) {
        throw errStrategyOld()
    }
}


//writeStrategy, 以「寫暫存檔再改名」寫出策略檔(格式化2空白之json), 任何失敗皆throw, 且既有檔不變、不留暫存檔; 回傳寫出之json字串(即檔案內容)
let writeStrategy = (fpStrategy, data) => {

    //c, 序列化失敗(如摘要含BigInt或循環參照)同為寫入失敗
    let c = ''
    try {
        c = JSON.stringify(data, null, 2)
    }
    catch (err) {
        throw new Error(MSG_WRITE)
    }

    chkFsResult(fsWriteTextAtomic(fpStrategy, c, { retries: RETRIES_RENAME }), MSG_WRITE)

    return c
}


export { chkNotLinkFolder, chkFdData, ensureFdData, errStrategyOld, readStrategyOld, chkRatioOld, writeStrategy, ptnTmpStrategy }
