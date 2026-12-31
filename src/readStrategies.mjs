import drop from 'lodash-es/drop.js'
import each from 'lodash-es/each.js'
import filter from 'lodash-es/filter.js'
import get from 'lodash-es/get.js'
import size from 'lodash-es/size.js'
import cstr from 'wsemi/src/cstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import cont from './cont.mjs'
import { chkNotLinkFolder, isFolderToList, listStrategyItems, readStrategyListed, ptnTmpStrategy } from './_fsData.mjs'


//ptnFnHash, genStrategyFileName所產生之雜湊檔名樣式`${mode}_${levelNumTrade}_${hash16}.json`
let ptnFnHash = /^(long|short)_\d+_[0-9a-f]{16}\.json$/


//textOf, 無效之fd轉為供印出之文字: 任何型別皆不拋錯(Symbol轉為'Symbol(…)', 無法轉為字串者如無原型物件、toString拋錯者改用其型別名稱)
let textOf = (v) => {
    try {
        return String(v)
    }
    catch (err) {
        return typeof v
    }
}


/**
 * 讀取儲存策略資料夾內各策略檔資訊
 *
 * 僅列舉fd第1層之檔案，資料夾不列入，寫策略檔時之暫存檔(`<雜湊格式之策略檔名>.<pid>-<時間戳>-<隨機碼>.tmp`，寫入中或行程中止所殘留)亦不列入，fd非資料夾或無任何檔案時回傳空陣列
 * fd本身為指向資料夾之連結(符號連結、junction、掛載點型)時throw(訊息為`invalid fd: must not be a link to a folder`；上層路徑經連結者不受限)
 * 讀不到不等於沒有: fd之狀態讀不到、列舉失敗，或須讀內容之策略檔讀取失敗(權限不足、被他行程占用等)時throw(訊息為`failed to read the strategy folder`，不帶路徑，系統有提供錯誤碼時如EPERM、EBUSY在err.code，列舉途中之狀態檢查失敗者可能沒有錯誤碼)，不回傳空陣列亦不略過該檔；稍後再呼叫即可。讀取時該檔已被刪除者視同不存在，依下述之略過或data為null
 * 各檔依opt.fromContent決定解析來源:
 *   'filename'為舊式檔名反解: 以主檔名(只剔除尾端之'.json')依cont.dlmPkgs切段，依序為tid、levelNumTrade與rEquivalentCumuProfitOrLossFinalNormYear，切不出tid者予以略過
 *   'content'為讀取檔內json之tid、tkid、levelNumTrade與summary等欄位(即estimKeys所寫出之策略內容)，非合法json或無tid欄位者予以略過，因需讀檔故較'filename'慢
 *   'auto'(預設)為逐檔判別: 檔名符合genStrategyFileName雜湊格式(`${mode}_${levelNumTrade}_${hash16}.json`)者走'content'，其餘走'filename'，故新舊格式混存時皆可列舉
 * tid依cont.dlmSeps切段，首段為mode，其餘為各key所組成之ps；切段皆以分隔字串原樣切開，不去各段之前後空白、不略過空段，故ps以分隔字串接回即為tid之key段
 * tkid為`${tid}:${levelNumTrade}`，與estimKeys內用於判斷同組keys與同交易次數級距之組合方式一致
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-trade-solve/blob/master/test/unit-readStrategies.test.mjs Github}
 * @function
 * @param {String} fd 輸入儲存策略資料夾字串
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Boolean} [opt.readContent=false] 輸入是否額外提供策略檔內容布林值，為true時各元素額外提供data欄位，內容非合法json時data為null，預設false
 * @param {String} [opt.fromContent='auto'] 輸入解析來源字串，可選'filename'(由檔名反解)、'content'(讀檔內json欄位)與'auto'(依檔名格式逐檔判別)，給予其他值時亦採'auto'，預設'auto'
 * @returns {Array} 回傳策略資訊陣列，各元素為{path,name,tkid,tid,levelNumTrade,rEquivalentCumuProfitOrLossFinalNormYear,mode,ps}，opt.readContent為true時額外提供data
 * @example
 *
 * import fs from 'fs'
 * import genStrategyFileName from './src/genStrategyFileName.mjs'
 *
 * let fd = './tmp/data-strategy'
 * fs.mkdirSync(fd, { recursive: true })
 *
 * //以genStrategyFileName之檔名規則儲存策略檔, 檔名為雜湊格式, 識別資訊由檔內json承載
 * let summary = { numTrade: 30, rEquivalentCumuProfitOrLossFinalNormYear: '31.25%' }
 * let fn = genStrategyFileName('btc', '4hr', 'long', ['price_ohlc_Close_param_ma_1day'], {}, summary)
 * let data = { tid: 'long ║ p_ohlc_c_param_ma_1day', tkid: 'long ║ p_ohlc_c_param_ma_1day:12', levelNumTrade: 12, mode: 'long', summary }
 * fs.writeFileSync(`${fd}/${fn}`, JSON.stringify(data), 'utf8')
 *
 * console.log(readStrategies(fd))
 * // => [
 * //   {
 * //     path: './tmp/data-strategy/long_12_b13ab15faf71e367.json',
 * //     name: 'long_12_b13ab15faf71e367.json',
 * //     tkid: 'long ║ p_ohlc_c_param_ma_1day:12',
 * //     tid: 'long ║ p_ohlc_c_param_ma_1day',
 * //     levelNumTrade: '12',
 * //     rEquivalentCumuProfitOrLossFinalNormYear: '31.25%',
 * //     mode: 'long',
 * //     ps: [ 'p_ohlc_c_param_ma_1day' ]
 * //   }
 * // ]
 *
 */
let readStrategies = (fd, opt = {}) => {

    //readContent
    let readContent = get(opt, 'readContent', false)

    //fromContent
    let fromContent = get(opt, 'fromContent', '')
    if (fromContent !== 'filename' && fromContent !== 'content') {
        fromContent = 'auto'
    }

    //check, fd本身為指向資料夾之連結者以固定訊息throw(寫入端estimKeys同拒), 不回空陣列
    if (isestr(fd)) {
        chkNotLinkFolder(fd, 'fd')
    }

    //check, 狀態讀不到者throw, 不回空陣列
    if (!isFolderToList(fd, 'fd')) {
        console.log(`invalid fd[${textOf(fd)}]`)
        return []
    }

    //vfps, 僅列舉fd第1層, 列舉失敗者throw
    let vfps = listStrategyItems(fd)
    vfps = filter(vfps, (v) => v.isFolder === false && !ptnTmpStrategy.test(v.name)) //略過寫策略檔時之暫存檔(寫入中或行程中止所殘留), 其內容可能不完整
    // console.log('vfps', vfps)

    //check
    if (size(vfps) === 0) {
        console.log(`fd[${fd}] no files`)
        return []
    }

    //ss
    let ss = []
    each(vfps, (v) => {

        //useContent, 'auto'依檔名是否符合雜湊格式逐檔判別
        let useContent = fromContent === 'content'
        if (fromContent === 'auto') {
            useContent = ptnFnHash.test(v.name)
        }

        //s
        let s = null

        if (useContent) {

            //data, 由檔內json取各欄位, 非合法json時為null, 讀不到者throw
            let data = readStrategyListed(v.path)

            //check
            if (data === null) {
                return true //跳出換下一個
            }

            //tid
            let tid = get(data, 'tid', '')

            //check
            if (!isestr(tid)) {
                return true //跳出換下一個
            }

            //levelNumTrade, 為與檔名反解之回傳格式一致, 轉為字串
            let levelNumTrade = cstr(get(data, 'levelNumTrade', ''))

            //rEquivalentCumuProfitOrLossFinalNormYear
            let rEquivalentCumuProfitOrLossFinalNormYear = get(data, 'summary.rEquivalentCumuProfitOrLossFinalNormYear', '')

            //ps, mode, 依分隔字串原樣切開(不去空白、不略過空段), 使ps與tid一致
            let ps = tid.split(cont.dlmSeps)
            let mode = get(ps, 0, '')
            ps = drop(ps)

            //tkid, 舊內容無tkid欄位時由tid與levelNumTrade組出
            let tkid = get(data, 'tkid', '')
            if (!isestr(tkid)) {
                tkid = `${tid}:${levelNumTrade}`
            }

            //s
            s = {
                path: v.path,
                name: v.name,
                tkid,
                tid,
                levelNumTrade,
                rEquivalentCumuProfitOrLossFinalNormYear,
                mode,
                ps,
            }

            //readContent
            if (readContent) {
                s.data = data
            }

        }
        else {

            //qs, 依分隔字串原樣切開(同下方之ps)
            let name = v.name.replace(/\.json$/, '') //只剔除尾端之副檔名, 名稱內其他位置之'.json'屬tid等各段之內容
            let qs = name.split(cont.dlmPkgs)

            //tid
            let tid = get(qs, 0, '')

            //check
            if (!isestr(tid)) {
                return true //跳出換下一個
            }

            //levelNumTrade, rEquivalentCumuProfitOrLossFinalNormYear, ps, mode
            let levelNumTrade = get(qs, 1, '')
            let rEquivalentCumuProfitOrLossFinalNormYear = get(qs, 2, '')
            let ps = tid.split(cont.dlmSeps)
            let mode = get(ps, 0, '')
            ps = drop(ps)

            //tkid
            let tkid = `${tid}:${levelNumTrade}`

            //s
            s = {
                path: v.path,
                name: v.name,
                tkid,
                tid,
                levelNumTrade,
                rEquivalentCumuProfitOrLossFinalNormYear,
                mode,
                ps,
            }

            //readContent
            if (readContent) {
                s.data = readStrategyListed(v.path) //非合法json時為null, 讀不到者throw
            }

        }

        //push
        ss.push(s)

    })

    return ss
}


export default readStrategies
