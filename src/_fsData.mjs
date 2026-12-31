import fs from 'fs'
import path from 'path'
import get from 'lodash-es/get.js'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import chkPath from 'wsemi/src/chkPath.mjs'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
import fsGetEntryKind from 'wsemi/src/fsGetEntryKind.mjs'
import fsIsFolder from 'wsemi/src/fsIsFolder.mjs'
import fsReadJson from 'wsemi/src/fsReadJson.mjs'
import fsTreeFolder from 'wsemi/src/fsTreeFolder.mjs'
import fsWriteTextAtomic from 'wsemi/src/fsWriteTextAtomic.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isnum from 'wsemi/src/isnum.mjs'
import isobj from 'wsemi/src/isobj.mjs'


//本檔為策略儲存資料夾之檢測與策略檔讀寫(內部用, 不入文件), 建夾、寫檔、覆寫前讀舊檔與列舉端之取狀態、列舉及讀檔只在此處; 失敗一律throw固定訊息(不帶路徑與輸入值),
//  原錯誤為系統錯誤者其代碼設於err.code; 舊檔內容無法解讀者code為'E_PARSE'


//MSG_NUL, MSG_CREATE, MSG_READ, MSG_WRITE, MSG_LIST, 固定訊息
let MSG_NUL = 'invalid fdData: must not contain a NUL character'
let MSG_CREATE = 'invalid fdData: must allow creating the folder'
let MSG_READ = 'invalid fdData: must allow reading existing strategy files'
let MSG_WRITE = 'invalid fdData: must allow writing strategy files'
let MSG_LIST = 'failed to read the strategy folder'


//RETRIES_RENAME, 改名取代既有策略檔遇占用類錯誤(Windows下目標檔被他行程開著, 即使只讀)之最大重試次數, 間隔依序50、100、…毫秒(wsemi fsWriteTextAtomic), 合計至多2.75秒
let RETRIES_RENAME = 10


//ptnTmpStrategy, 寫策略檔時之暫存檔名樣式`${策略檔名}.${pid}-${時間戳}-${隨機碼}.tmp`(wsemi fsWriteTextAtomic之命名), 供讀取端略過寫入中或殘留之暫存檔
let ptnTmpStrategy = /^(long|short)_\d+_[0-9a-f]{16}\.json\.\d+-[0-9a-z]+-[0-9a-z]*\.tmp$/


//CODES_ABSENT, 取狀態(本身或跟隨連結後)所得、代表不存在(含懸空或循環之連結)或過長而不可能存在之系統錯誤碼
let CODES_ABSENT = ['ENOENT', 'ENOTDIR', 'ELOOP', 'ENAMETOOLONG']


//kindSelf, fd本身(不跟隨連結)之項目種類(wsemi之fsGetEntryKind): 不存在者為'none'; 狀態讀不到(權限、占用、開檔數過多等)者無從得知, throw讀不到之固定訊息(系統有提供錯誤碼時在code), 不當成不存在
let kindSelf = (fd) => {
    let r = fsGetEntryKind(fd)
    if (CODES_ABSENT.includes(get(r, 'error.code', ''))) {
        return 'none'
    }
    return chkFsResult(r, MSG_LIST)
}


//isDirFollow, fd(跟隨連結後)是否為資料夾: 不存在者視為否; 狀態讀不到(權限、占用、開檔數過多等)者無從得知, throw讀不到之固定訊息(系統錯誤碼於code), 不當成不存在而往下走
let isDirFollow = (fd) => {
    try {
        return fs.statSync(fd).isDirectory()
    }
    catch (error) {
        if (CODES_ABSENT.includes(get(error, 'code', ''))) {
            return false
        }
        return chkFsResult({ error }, MSG_LIST) //恆拋錯
    }
}


//chkNotLinkFolder, 策略夾fd本身為指向資料夾之連結(符號連結、junction、掛載點型)時throw: 本身之種類為連結而跟隨連結後是資料夾;
//  本身之狀態一律先讀(不以跟隨後是資料夾為前提, 否則既有之檔案與尚不存在者讀不到時會放行), 他行程於其間建立之實體資料夾不誤判(本身之種類不是連結);
//  以path.resolve去尾端分隔字元(部分平台帶尾端分隔字元之路徑會跟隨連結); 只判定末段, 上層路徑經連結者不論
//  本身或跟隨後之狀態讀不到(權限、占用、開檔數過多等)者無從得知是否為連結, throw讀不到之固定訊息(系統錯誤碼於code), 不報為連結, 亦不放行
//  fd須為字串(空字串與含NUL者不是路徑, 不查, 由呼叫端各自處置); name為訊息中之參數名
let chkNotLinkFolder = (fd, name) => {
    if (chkPath(fd, name) !== '') {
        return
    }
    let p = path.resolve(fd)
    let kind = kindSelf(p)
    if (isDirFollow(p) && kind === 'link') {
        throw new Error(`invalid ${name}: must not be a link to a folder`)
    }
}


//isFolderToList, 列舉端(readStrategies)之fd是否為可列舉之實體資料夾: 無效路徑(非字串、空字串、含NUL)、不存在或不可能存在(CODES_ABSENT)、檔案與懸空連結為false;
//  狀態讀不到(權限、占用、開檔數過多等)者throw固定訊息, 不當成不存在(否則呼叫端會把讀不到之策略庫當成空的而據以覆寫)
//  連結者另由chkNotLinkFolder查所指之狀態: 所指為資料夾者拒收, 所指不存在者為懸空, 所指讀不到者同上throw
let isFolderToList = (fd, name) => {
    if (chkPath(fd, name) !== '') {
        return false
    }
    let kind = kindSelf(fd)
    if (kind === 'link') {
        chkNotLinkFolder(fd, name)
    }
    return kind === 'folder'
}


//listStrategyItems, 列舉策略夾fd第1層之項目(opt.levelLimit未給會窮舉全部層級, 故須明給1); 列舉失敗(無列舉權限、其間變為讀不到或被移除等)一律throw固定訊息, 原錯誤有系統錯誤碼者保留於code
let listStrategyItems = (fd) => {
    try {
        return fsTreeFolder(fd, { levelLimit: 1 })
    }
    catch (error) {
        return chkFsResult({ error }, MSG_LIST) //恆拋錯
    }
}


//readStrategyListed, 列舉端讀取單一策略檔之內容: 不存在(列舉後被他行程刪除, ENOENT)與非合法json者回null; 其餘讀取失敗(權限、占用等)throw固定訊息, 不當成內容不合格而略過
let readStrategyListed = (fp) => {
    let r = fsReadJson(fp) //回傳{success}或{error}, 解析失敗之error為SyntaxError
    if (r.error instanceof SyntaxError || get(r, 'error.code', '') === 'ENOENT') {
        return null
    }
    return chkFsResult(r, MSG_LIST)
}


//chkFdData, 各進入點之fdData檢測: 須為非空字串、不含NUL字元(含NUL之路徑無法建立)、且非指向資料夾之連結, 於載入數據與寫入之前拒收
let chkFdData = (fdData) => {
    if (!isestr(fdData)) {
        throw new Error('invalid fdData: must be a non-empty string')
    }
    if (fdData.includes('\0')) {
        throw new Error(MSG_NUL)
    }
    chkNotLinkFolder(fdData, 'fdData')
}


//ensureFdData, fdData(經path.resolve, 同寫檔之位置)不是實體資料夾時建立; 建不出即throw
//  進入點檢測之後才成為指向資料夾之連結、或變為讀不到狀態者同chkFdData拒收, 且先於建夾(狀態讀不到者不得先建出資料夾); 建夾回報失敗但已是實體資料夾者(他行程同時建立)不算失敗
let ensureFdData = (fdData) => {
    let p = path.resolve(fdData)
    if (fsIsFolder(p)) {
        return
    }
    chkNotLinkFolder(p, 'fdData')
    let r = fsCreateFolder(p)
    if (r.error && fsIsFolder(p)) {
        return
    }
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


//summaryAsWritten, 回測摘要寫入策略檔後再讀回之內容(序列化一次再解析), 供呼叫端以之衍生各欄位、判斷是否寫入並寫出, 使判斷所用之值與檔內之值同源:
//  記憶體內之摘要可帶toJSON、存取器或不可列舉之屬性, 其值可能與寫出者不同; 以鍵'summary'包住, 使toJSON收到之鍵同實際寫出時
//  無法序列化(如含BigInt或循環參照)同為寫入失敗, throw其固定訊息
let summaryAsWritten = (summary) => {
    try {
        return JSON.parse(JSON.stringify({ summary })).summary
    }
    catch (err) {
        throw new Error(MSG_WRITE)
    }
}


//writeStrategy, 以「寫暫存檔再改名」寫出策略檔(格式化2空白之json), 任何失敗皆throw, 且既有檔不變、不留暫存檔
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
}


export { chkNotLinkFolder, isFolderToList, listStrategyItems, readStrategyListed, chkFdData, ensureFdData, errStrategyOld, readStrategyOld, chkRatioOld, summaryAsWritten, writeStrategy, ptnTmpStrategy }
