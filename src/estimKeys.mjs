import path from 'path'
import cloneDeep from 'lodash-es/cloneDeep.js'
import each from 'lodash-es/each.js'
import get from 'lodash-es/get.js'
import isEqual from 'lodash-es/isEqual.js'
import join from 'lodash-es/join.js'
import map from 'lodash-es/map.js'
import round from 'lodash-es/round.js'
import size from 'lodash-es/size.js'
import cdbl from 'wsemi/src/cdbl.mjs'
import cint from 'wsemi/src/cint.mjs'
import dig from 'wsemi/src/dig.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import iseint from 'wsemi/src/iseint.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isnum from 'wsemi/src/isnum.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import istime from 'wsemi/src/istime.mjs'
import rang from 'wsemi/src/rang.mjs'
import wround from 'wsemi/src/round.mjs'
import setOwnKey from 'wsemi/src/setOwnKey.mjs'
import omlRGA from 'w-optimization/src/omlRGA.mjs'
import omlDE from 'w-optimization/src/omlDE.mjs'
import omlHS from 'w-optimization/src/omlHS.mjs'
import omlPSO from 'w-optimization/src/omlPSO.mjs'
import omlACO from 'w-optimization/src/omlACO.mjs'
import dataProvide from 'w-data-tdprovide'
import runStrategy from 'w-trade-backtest/src/runStrategy.mjs'
import parseBarTime from 'w-trade-backtest/src/barTime.mjs'
import buildBaseUnitNotional from 'w-trade-backtest/src/buildBaseUnitNotional.mjs'
import abbrId from './_abbrId.mjs'
import cont from './cont.mjs'
import genTid from './genTid.mjs'
import genSid from './genSid.mjs'
import p2r from './p2r.mjs'
import calcLevelNumTrade from './calcLevelNumTrade.mjs'
import calcFitness from './calcFitness.mjs'
import genStrategyFileName from './genStrategyFileName.mjs'
import { parseLevelNumTradeBounds, tagLevelNumTrade } from './_levelNumTradeBounds.mjs'
import { chkFdData, ensureFdData, errStrategyOld, readStrategyOld, chkRatioOld, summaryAsWritten, writeStrategy } from './_fsData.mjs'


//THS_COND_MAX, 條件門檻格點之點數上限(格點記於每個策略檔之solve.thsCond, 故設上限)
let THS_COND_MAX = 1001


//parseThsPct, 止盈止損候選opt.thsTp、opt.thsSl(百分比)之檢測與轉換(內部用, 不入文件)
//  v為null、undefined或空陣列者為未給, 回傳null(採預設候選); 給予者須為陣列, 各元素為有效數字(數字或數字字串, 以isenum判定, cdbl轉為數值), 且除以100取至小數3位(同設計變數還原之取捨: round(v / 100, 3))後須大於0,
//  即為0、負數、或小於0.05(取捨後為0)者無效(w-trade-backtest之settings.rTakeProfit與settings.rStopLoss須為正數); 止盈止損影響下單之金額與回測結果, 給了而無效即throw、不改用預設(跨套件規格〈輸入參數之檢測機制〉§11);
//  各元素只讀取一次(檢測之值即使用之值), 回傳轉為數值之新陣列(不改呼叫端之陣列)
//  無效即throw `invalid ${name}: must be a non-empty array of positive numbers that stay positive after rounding`(不含輸入值)
let parseThsPct = (v, name) => {

    if (v === null || v === undefined || (Array.isArray(v) && v.length === 0)) {
        return null
    }

    let msg = `invalid ${name}: must be a non-empty array of positive numbers that stay positive after rounding`
    if (!Array.isArray(v)) {
        throw new Error(msg)
    }

    let ths = []
    for (let i = 0; i < v.length; i++) {
        let th = v[i]
        if (!isenum(th)) {
            throw new Error(msg)
        }
        th = cdbl(th)
        if (!(round(th / 100, 3) > 0)) {
            throw new Error(msg)
        }
        ths.push(th)
    }

    return ths
}


//parseThsCond, 條件門檻格點opt.thsCond之檢測、轉換與編碼(內部用, 不入文件)
//  v為null、undefined或空陣列者為未給, 回傳null(採預設格點); 給予者須為陣列且至多THS_COND_MAX點, 各元素為有效數字(數字或數字字串, 以isenum判定), 轉為數值(cdbl)後須嚴格遞增, 各元素只讀取一次(檢測之值即使用之值)
//  編碼: 平移量vdir = max(格點絕對值之最大者, 2) * 5(格點落於[-2,2]者與預設同為10), '>'組為各格點+vdir(皆>0)、'<'組為各格點-vdir(皆<0), 兩組各須仍嚴格遞增且為有限數(平移後相鄰格點不可因浮點而合併), 否則視為無效
//  回傳{ths(轉為數值之新陣列), values(設計變數之可用值, '>'組在前), mapCond(可用值→{sym,th}, th為格點原值, 解碼不經浮點運算故可精確重現)}
//  無效即throw `invalid opt.thsCond: must be a non-empty array of at most 1001 strictly increasing finite numbers`(不含輸入值)
let parseThsCond = (v) => {

    if (v === null || v === undefined || (Array.isArray(v) && v.length === 0)) {
        return null
    }

    let msg = `invalid opt.thsCond: must be a non-empty array of at most ${THS_COND_MAX} strictly increasing finite numbers`
    if (!Array.isArray(v) || v.length > THS_COND_MAX) {
        throw new Error(msg)
    }

    //ths
    let ths = []
    for (let i = 0; i < v.length; i++) {
        let th = v[i]
        if (!isenum(th)) {
            throw new Error(msg)
        }
        th = cdbl(th)
        ths.push(th)
    }

    //vdir
    let thLim = Math.max(Math.abs(ths[0]), Math.abs(ths[ths.length - 1]), 2)
    let vdir = thLim * 5

    //valuesU, valuesL, 嚴格遞增於平移後之兩組檢查: 平移為單調之運算, 平移後嚴格遞增即原值嚴格遞增(未排序者thLim雖可能取錯, 必於此不通過), 且排除平移後相鄰點合併與溢位;
    //  原值嚴格遞增且vdir為最大絕對值之5倍(以上), 故'>'組恆>0、'<'組恆<0
    let valuesU = map(ths, (th) => th + vdir)
    let valuesL = map(ths, (th) => th - vdir)
    let isOk = (vs) => vs.every((x, i) => Number.isFinite(x) && (i === 0 || x > vs[i - 1]))
    if (!isOk(valuesU) || !isOk(valuesL)) {
        throw new Error(msg)
    }

    //mapCond
    let mapCond = new Map()
    each(ths, (th, i) => {
        mapCond.set(valuesU[i], { sym: '>', th })
        mapCond.set(valuesL[i], { sym: '<', th })
    })

    return {
        ths,
        values: [...valuesU, ...valuesL],
        mapCond,
    }
}


//buildOptReader, opt之讀取器(內部用, 不入文件): 使一次estimKeys內opt之各鍵只讀取一次(跨套件規格〈輸入參數之檢測機制〉V11)
//  read(key, def): 讀取opt[key](只在首次, 其後取快取), 值為undefined時回傳def(同lodash之get); opt為null或undefined視為無任何鍵; 讀取拋錯原樣上拋
//  rest(): 傳給最佳化函數之物件, 其鍵、順序與值同{ ...opt }(自有且可列舉之鍵, 含Symbol鍵), 惟read已讀取之鍵取讀得之值而不再讀取
let buildOptReader = (opt) => {
    let has = opt !== null && opt !== undefined
    let cache = new Map()
    let read = (key, def = null) => {
        if (!cache.has(key)) {
            cache.set(key, has ? opt[key] : undefined)
        }
        let v = cache.get(key)
        return v === undefined ? def : v
    }
    let rest = () => {
        let r = {}
        if (!has) {
            return r
        }
        let o = Object(opt)
        for (let k of Reflect.ownKeys(o)) {
            if (Object.prototype.propertyIsEnumerable.call(o, k)) {
                setOwnKey(r, k, cache.has(k) ? cache.get(k) : o[k])
            }
        }
        return r
    }
    return { read, rest }
}


//parseProvideData, 預建之序列提供者opt.provideData之檢測(內部用, 不入文件)
//  未給(null或undefined)回傳null(由estimKeys以fdOhlc、fdParam自建, 同既有); 給予者須為物件(isobj)且其buildGetTimeSeriesByTimeRange為函數, 回傳{provideData, buildGetTimeSeriesByTimeRange}(該鍵經讀取器、該方法於本函數內各只讀取一次, 檢測之值即使用之值);
//  決定回測所讀之序列(資料口徑), 給了而無效即throw、不改為自行讀檔(跨套件規格〈輸入參數之檢測機制〉§11); 讀取拋錯(存取器、已撤銷之Proxy)同無效
//  無效即throw `invalid opt.provideData: must be an object whose buildGetTimeSeriesByTimeRange returns a function`(不含輸入值)
let MSG_PROVIDE_DATA = 'invalid opt.provideData: must be an object whose buildGetTimeSeriesByTimeRange returns a function'
let parseProvideData = (readOpt) => {
    let pd = null
    let fun = null
    try {
        pd = readOpt('provideData')
        if (pd === null || pd === undefined) {
            return null
        }
        if (isobj(pd)) {
            fun = pd.buildGetTimeSeriesByTimeRange
        }
    }
    catch (err) {
        fun = null
    }
    if (!isfun(fun)) {
        throw new Error(MSG_PROVIDE_DATA)
    }
    return { provideData: pd, buildGetTimeSeriesByTimeRange: fun }
}


//keyOfXs, 設計變數組之精確鍵(內部用, 不入文件), 供同一次estimKeys內記憶各組之評估結果:
//  xs須為陣列且各元素皆為number(否則回傳null, 不記憶、照常評估); 各元素以String取最短可還原之十進位寫法(相異之雙精度值必得相異之字串), -0另記為'-0'(String(-0)為'0'), 以逗號串接(數字之字串不含逗號, 故串接為單射)
let keyOfXs = (xs) => {
    if (!Array.isArray(xs)) {
        return null
    }
    let ks = []
    for (let i = 0; i < xs.length; i++) {
        let x = xs[i]
        if (typeof x !== 'number') {
            return null
        }
        ks.push(Object.is(x, -0) ? '-0' : String(x))
    }
    return ks.join(',')
}


//timeKeyOf, 策略settings之時間口徑之識別字串(內部用, 不入文件), 供同tkid覆寫前比對新舊口徑:
//  缺timeBasis(undefined或null)等同'open'; 'open'時不計intervalSec(只給intervalSec不改任何績效數字, 故既有策略與本次只差intervalSec者為同一口徑); 'span'時為`span:${intervalSec}`;
//  無法解讀者(timeBasis非'open'或'span'、'span'而intervalSec非正整數)回傳null(舊檔為此者拒寫, 見readBasisOld)
let timeKeyOf = (settings) => {
    let tb = get(settings, 'timeBasis', null)
    if (tb === null || tb === 'open') {
        return 'open'
    }
    if (tb === 'span') {
        let iv = get(settings, 'intervalSec', null)
        return iseint(iv, { min: 1 }) ? `span:${cint(iv)}` : null
    }
    return null
}


/**
 * 針對指定keys率定各key之門檻與止盈止損，求解最佳策略
 *
 * 設計變數為[止損比例, 止盈比例, ...各key之門檻]，止損與止盈由opt.thsSl與opt.thsTp給予之百分比清單離散取值
 * 各key門檻取值範圍為[-thLim,thLim]切為thLim*20段，並各自平移+vdir與-vdir(vdir=thLim*5)為兩組，使解值恆大於0代表'>'條件、恆小於0代表'<'條件，還原時再扣除平移值，故單一設計變數即同時涵蓋大於與小於兩種條件
 * 未給opt.thsCond時thLim為2(格點為-2至2、步長0.1共41點，與K線週期及因子尺度無關)，還原之門檻取至小數3位；給opt.thsCond(門檻格點陣列)時改以其為各key共用之格點('>'與'<'兩組相同)，平移量vdir為max(格點絕對值之最大者,2)*5(格點落於[-2,2]者同為10)，每個key之設計變數可用值為格點數之2倍，還原時直接查回格點原值(不經浮點運算，入庫之門檻必為所給格點之一)
 * 以w-optimization之最佳化函數求解，由opt.methodOml指定演算法，各次計算皆以w-trade-backtest之runStrategy回測並經calcFitness計算適應值；亦可由opt.funRunStrategyCustom注入自訂評估核心加速求解(如以w-trade-backtest之buildStrategyFastSession預算first-touch表與因子對位序列)，注入僅回傳精簡欄位之核心時可配合opt.useRunStrategyBeforeSave於存檔前重跑完整回測，使落地summary維持完整欄位口徑；存檔前重跑後檔內numTrade、levelNumTrade、tkid、fitness與檔名皆由重跑之summary重新衍生，確保檔名與檔案內容同源一致；是否入庫亦以重跑之結果為準：重跑後以其summary重算三門檻，未達者不寫檔，寫入前之優劣比較一律用重跑之等效年化盈虧(不論檔名是否改變)；評估核心之成績於重跑之前只用來判斷是否需要重跑(其未達三門檻，或同檔名已有等效年化盈虧不低於其值之策略者，不重跑亦不寫檔，故評估核心低估之策略不入庫)；回傳給最佳化函數之適應值一律為評估核心者(有重跑之該次評估亦同)
 * 寫入策略檔之摘要與判斷是否寫入所用者同源：評估核心之結果達三門檻(有存檔前重跑者另須通過重跑前之預查)後，欲寫入之摘要(有重跑者為重跑所得，否則為評估核心所得)先序列化一次，檔內之衍生欄位、檔名、三門檻與優劣比較皆取讀回之內容，故摘要帶toJSON、存取器等而寫出之值與記憶體內不同者，一律以寫出之值為準；無法序列化者於比較之前即reject(訊息同寫入失敗)
 * 各次計算結果若同時滿足交易次數、勝率與最終等效年化盈虧三門檻(有存檔前重跑者，重跑之結果亦須滿足)，則以genStrategyFileName產生檔名存入fdData；檔名為tkid(tid+交易次數級距)之純函數，故直接組出檔名查詢既有策略(O(1)，不列舉全庫)，同tkid已有策略時僅於最終等效年化盈虧更佳時原地覆寫，故同tkid恆僅一檔；覆寫前驗證舊檔內tkid、name、interval與keys(舊檔有keys者)與本次一致，不一致代表雜湊碰撞(tid為keys縮寫而得，縮寫後相同而keys不同者其tkid與檔名皆同)，直接throw以避免無聲覆寫；舊檔存在而讀不出可比較之內容時一律不覆寫而reject(訊息為`invalid fdData: must allow reading existing strategy files`)：讀取失敗(如被他行程獨占或無權限)者code為系統錯誤碼(如EBUSY、EPERM、EACCES)，非json、非物件、其settings之口徑無法解讀(settings非物件、unit有值而buildBaseUnitNotional無法解析、timeBasis非'open'或'span'、'span'而intervalSec非正整數)、或須比較時其summary.rEquivalentCumuProfitOrLossFinalNormYear非百分比字串(空字串代表無交易，可比較)者code為'E_PARSE'；舊檔不存在者照常寫入
 * 交易次數級距未給opt.levelNumTradeBounds時採calcLevelNumTrade之預設級距(與K線週期無關)，tkid為`${tid}:${levelNumTrade}`；給opt.levelNumTradeBounds(各級距之下界)時級距代碼為不大於交易次數之最大下界，tkid為`${tid}:${levelNumTrade}@${下界以逗號串接}`，檔名之雜湊隨之不同，故同一資料夾混用不同級距設定時各自去重、互不覆寫(覆寫前之tkid驗證亦含級距設定)
 * 策略檔內容除策略本體(tid、sid、name、symbol、interval、keyOhlc、mode、conds、settings)與summary、fitness外，另落地tkid、numTrade、levelNumTrade、keys與solve區塊(timeStart、timeEnd、methodOml、thNumTrade、thRWin、thREquivalentCumuProfitOrLossFinalNormYear、thsTp、thsSl、timeSolved；給opt.thsCond或opt.levelNumTradeBounds時另於thsSl之後記轉為數值之thsCond與levelNumTradeBounds，未給者不記)，使識別與求解條件欄位自足，不依賴檔名
 * 策略之settings為{uIni,uTrade,rTakeProfit,rStopLoss,rFee}，uIni取opt.uIni(未給為1000)、uTrade恆為1、rFee恆為0.0005；給opt.unit時另含unit(補齊buffer與units，交易規則之其他欄位如查得時刻與來源原樣保留)，回測依基礎單位定每單名義(不讀uTrade)，交易規則與緩衝隨策略檔落地；給opt.intervalSec或opt.timeBasis時再於其後附加有給之鍵(intervalSec、timeBasis，轉換後之值)，回測與重放依之；未給opt.uIni、opt.unit、opt.intervalSec與opt.timeBasis時settings與既有逐位相同
 * opt.intervalSec(每根K線之秒數)與opt.timeBasis(時間口徑'open'或'span')之名稱與語意同w-trade-backtest之settings.intervalSec、settings.timeBasis：只給intervalSec(或timeBasis為'open')不改任何績效數字；timeBasis為'span'(須同時給intervalSec)時持倉天數與回測天數依實際時點計，等效年化隨之改變，故入庫門檻與適應值亦隨之；給予任一者時以w-trade-backtest(>=1.1.43)之src/barTime.mjs預設匯出parseBarTime檢測(與回測各路徑同一函數，判準與訊息由回測套件定)，寫入settings之值以其回傳之轉型值為準；intervalSec須與K線之實際間距一致(本套件與回測套件皆不檢查)；同一資料夾之所有寫入者須用同一時間口徑(口徑不同即不比優劣而覆寫，見下)
 * opt.uIni、opt.unit、opt.thsTp、opt.thsSl、opt.thsCond、opt.levelNumTradeBounds與opt.intervalSec之數值收數字或數字字串，檢測通過即轉為數值後使用與落地(檢測之值即使用之值)，策略檔內為數值而非原字串；opt.thNumTrade、opt.thRWin與opt.thREquivalentCumuProfitOrLossFinalNormYear為入庫之篩選門檻，無效時改用預設(不影響下單金額)，其餘各選項給了而無效即throw，訊息為`invalid opt.<名稱>: must be <種類>`且不含輸入值，於載入數據、建立fdData之前(經estimPicks、estimComps、estimFinder呼叫時，指標key之列舉與opt.funFilterKeys*回呼先於此檢測，仍先於建立fdData與寫檔)
 * 單一策略不設持倉門檻：最大持倉名義(summary.uTradeAllMax，給opt.unit時為實際名義)是否超過uIni不檢、不剔除，只隨summary落地；入庫條件與適應值不變
 * 同tkid已有策略時，若既有策略檔之settings.unit與本次不同(一方有一方無，或交易規則三欄、緩衝、單位數不同；查得時刻與來源等記錄欄不計)，或時間口徑不同(缺timeBasis等同'open'；'open'時不計intervalSec；'span'與'open'不同，'span'之intervalSec不同亦不同)，視為新舊口徑混存，不以等效年化比較而以本次口徑覆寫，並於opt.useShowLog為true時於寫入成功後在日誌記一行警告(不帶值)；口徑相同者照舊以等效年化比較；既有策略檔之口徑無法解讀者不屬此列，一律不覆寫(見上)
 * opt.useShowLog為true時，日誌中之「每次下單金額」於未給opt.unit時為uTrade，給opt.unit時各單名義依基礎單位而異，改顯示summary可得之最大持倉名義(summary.uTradeAllMax)
 * opt除下列各欄位外，其餘欄位皆原樣傳遞至所選之最佳化函數，兩者欄位名稱無重疊，故可一併給予求解設定；一次呼叫內opt之各鍵只讀取一次(傳給最佳化函數者之鍵同{ ...opt }，值為讀得者)
 * 各演算法共通之設定為NContiguous(最佳解連續未更新次數上限，預設100)、NRepeat、NCore、ModeOutLimit、UseRepeat、UseImmigration、LocalSearchMethod與funGetBetter、funGenerationBefore、funGenerationAfter三接口；族群數與迴圈數之欄位名稱各演算法不同，RGA與DE為Np與Ng、PSO為Np與Nl、HS為Ns與Ni、ACO為Na與Nl；另各演算法有其專屬超參數，如PSO之psoC1Start、RGA之rgaCrossover、DE之deFStart、HS之hsHMCRStart與ACO之acoAlphaStart等，隨代數變化之參數以`…Start`、`…End`、`…Dynamic`三鍵給予(如deFStart、deFEnd、deFDynamic)
 * 預設之求解量甚大(單一key約需1萬7千次回測)，僅需快速試算時可調小族群數與NContiguous；求解耗時隨key數增加：評估次數與單次評估之條件數同時增加，使用局部搜尋者(各演算法之預設)約隨key數之平方或略高成長，不使用者(LocalSearchMethod給'None')約成正比
 * name、symbol、interval、fdOhlc、fdParam、timeStart、timeEnd、keys、fdData無效或mode非'long'或'short'時throw(keys之任一元素含tid之分隔字串' ║ '者(含以' ║'結尾，與分隔字串相接後提早成為分隔者，以及剔除`${name}_`、`${interval}_`與縮寫後才出現者)無法由tid還原，訊息為`invalid keys: must not contain the separator ' ║ '`；fdData含NUL字元時訊息為`invalid fdData: must not contain a NUL character`；fdData本身為指向資料夾之連結(符號連結、junction、掛載點型)時訊息為`invalid fdData: must not be a link to a folder`，上層路徑經連結者不受限；fdData本身或其連結所指之狀態讀不到(權限、占用、開檔數過多等)時無從得知是否為連結，訊息為`failed to read the strategy folder`，不存在者不在此列)
 * fdData不存在而無法建立(或既有者不是資料夾)時reject(訊息為`invalid fdData: must allow creating the folder`，於載入數據之前)
 * 策略檔以「寫暫存檔(`<檔名>.<pid>-<時間戳>-<隨機碼>.tmp`，同資料夾)再改名取代」寫出，改名遇占用類錯誤(Windows下目標檔被他行程開著)時重試至多10次(合計至多2.75秒)；寫入失敗(含摘要無法序列化)時reject(訊息為`invalid fdData: must allow writing strategy files`)，求解隨即中止，既有策略檔不變、不留暫存檔
 * 上述fdData之狀態、建立、讀舊檔與寫入之訊息皆不帶路徑與輸入值，原錯誤為系統錯誤(如EACCES、EPERM、ENOSPC)時其代碼設於錯誤物件之code
 * 同一次呼叫內，最佳化函數送入之設計變數組(各元素皆為數值之陣列)以其精確值為鍵記憶評估結果：重複之組未達入庫三門檻者，或達門檻而本次已知其策略檔之等效年化盈虧不低於其值者(覆寫前之比較必不覆寫)，直接回傳評估核心之適應值(與重新評估所得相同)，不再呼叫評估核心、不存檔前重跑、不讀寫策略檔，日誌照記(序號為該次評估之序號)；其餘重複之組照常評估；前提為評估核心是策略之決定性函數(同一策略恆得同一摘要)，注入之核心若帶隨機或依呼叫次數而變，重複之組不會重新評估
 * 是否寫入以寫入前之比較為準：有存檔前重跑者於重跑結束後，於同一段同步程式內重讀同名檔、以重跑之等效年化盈虧比較、寫入，重跑期間他寫入者寫入之較佳策略不被覆寫(覆寫之日誌於寫入成功後才記，實際覆寫者恰記一行，寫入失敗者不記)；重讀至改名完成之間另一執行緒或行程恰寫入同名檔者仍可能被覆寫(不以檔案鎖排除)
 * 覆寫前之比較(不限於重複之組)：本次已讀過(身分與口徑皆同)或寫過同檔名之策略(寫過者以實際寫出內容之值為準)，且所知之等效年化盈虧不低於新值時，不再讀檔即判為不覆寫；同一資料夾之他寫入者(另一求解行程)只寫入較佳者時(同一基礎單位與時間口徑)，結果與每次讀檔相同(所知之值皆為策略檔內之值，評估核心與存檔前重跑之等效年化盈虧不同者亦同)
 * 求解時間solve.timeSolved於要寫入策略檔時才以ott()取得(不寫檔之評估不呼叫ott())；opt.useShowLog之日誌摘要只在其為true時組成
 * 給opt.provideData(預建之序列提供者，如以同一fdOhlc、fdParam建立之w-data-tdprovide)時，以其buildGetTimeSeriesByTimeRange(timeStart, timeEnd)取本次時間窗之序列查詢函數，不再由fdOhlc、fdParam建立提供者與讀檔(fdOhlc、fdParam仍須為非空字串)；同一行程內之多次呼叫共用同一提供者時，序列檔只讀一次(w-data-tdprovide依時間窗快取)；提供者之資料須與fdOhlc、fdParam一致且求解期間不變，本套件不檢查
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-trade-solve/blob/master/test/unit-estimKeys.test.mjs Github}
 * @function
 * @param {Function} ott 輸入時區時間函數，傳入時間字串回傳dayjs時間物件，未傳入時回傳當下時間(供solve.timeSolved記錄)，可用w-trade-backtest/src/ott.mjs
 * @param {String} name 輸入幣種名稱字串，例如'btc'，用於組出K線序列key(`${name}_price_${interval}`)與縮寫tid
 * @param {String} symbol 輸入交易對名稱字串，例如'BTCUSDT'，僅儲存至策略內供辨識
 * @param {String} interval 輸入K線週期字串，例如'4hr'
 * @param {String} fdOhlc 輸入儲存K線(ohlc)序列資料夾字串
 * @param {String} fdParam 輸入儲存指標參數序列資料夾字串
 * @param {String} timeStart 輸入回測起始時間字串，格式'YYYY-MM-DDTHH:mm:ss'，格式不合者於建立fdData之前throw(訊息為`invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss`，收拒同w-data-tdprovide)；給opt.provideData時不檢格式，由該提供者決定收拒
 * @param {String} timeEnd 輸入回測結束時間字串，格式'YYYY-MM-DDTHH:mm:ss'，格式不合者於建立fdData之前throw(訊息為`invalid timeEnd: must be a time string YYYY-MM-DDTHH:mm:ss`，收拒同w-data-tdprovide)；給opt.provideData時不檢格式，由該提供者決定收拒
 * @param {String} mode 輸入交易方向字串，可選'long'或'short'
 * @param {Array} keys 輸入待率定門檻之指標key字串陣列，各元素不可含分隔字串' ║ '(tid以其串接，含之者無法還原；含剔除與縮寫後才出現者，見上)
 * @param {String} fdData 輸入儲存策略資料夾字串(不可含NUL字元，不可為指向資料夾之連結)，不存在時自動建立，無法建立、讀不出既有策略檔或寫入策略檔失敗時reject
 * @param {Object} [opt={}] 輸入設定物件，預設{}，除下列欄位外皆傳遞至所選之最佳化函數，故可另給NContiguous等求解設定
 * @param {String} [opt.methodOml='PSO'] 輸入最佳化演算法字串，可選'RGA'(實數型基因演算法)、'DE'(差分進化法)、'HS'(和聲搜尋法)、'PSO'(粒子群最佳化)與'ACO'(蟻群最佳化)，給予其他值時亦採'PSO'，預設'PSO'
 * @param {Array} [opt.thsTp=[1,2,3,4,5,6,7,8,9,10]] 輸入止盈門檻百分比陣列(各元素為正數之數字或數字字串，通過即轉為數值；除以100取至小數3位後須仍大於0，即不得為0、負數或小於0.05)，給予而無效時throw(訊息為`invalid opt.thsTp: must be a non-empty array of positive numbers that stay positive after rounding`，不含輸入值；止盈影響下單之金額與回測結果，不改用預設)，null、空陣列或未給為預設，預設[1,2,3,4,5,6,7,8,9,10]
 * @param {Array} [opt.thsSl=[1,2,3,4,5,6,7,8,9,10]] 輸入止損門檻百分比陣列(規則與opt.thsTp相同)，給予而無效時throw(訊息為`invalid opt.thsSl: must be a non-empty array of positive numbers that stay positive after rounding`)，null、空陣列或未給為預設，預設[1,2,3,4,5,6,7,8,9,10]
 * @param {Array} [opt.thsCond=null] 輸入各key條件門檻之格點陣列(各元素為有效數字或數字字串，轉為數值後須嚴格遞增；各key與'>'、'<'兩方向共用)，入庫之門檻必為其中之一(原值，不取捨小數位)，至多1001點(記於每個策略檔之solve.thsCond)，給予而無效時throw(訊息為`invalid opt.thsCond: must be a non-empty array of at most 1001 strictly increasing finite numbers`)，null、空陣列或未給為預設格點(-2至2、步長0.1，還原取至小數3位)，預設null
 * @param {Array} [opt.levelNumTradeBounds=null] 輸入交易次數各級距之下界陣列(正整數或整數字串，轉為數值後須嚴格遞增，至多101個，記於每個策略檔之tkid與solve.levelNumTradeBounds)，級距代碼為不大於交易次數之最大下界(小於首個下界者為0)，tkid另帶級距設定(`${tid}:${levelNumTrade}@${下界以逗號串接}`)，給予而無效時throw(訊息為`invalid opt.levelNumTradeBounds: must be a non-empty array of at most 101 strictly increasing positive integers`)，null、空陣列或未給為calcLevelNumTrade之預設級距，預設null
 * @param {Integer|String} [opt.intervalSec=null] 輸入每根K線之秒數(正整數或整數字串；判準與訊息由w-trade-backtest之parseBarTime決定，寫入其回傳之轉型值；須與K線之實際間距一致，本套件與回測套件皆不檢查)，給予時附加於策略之settings.intervalSec(只給此鍵不改任何績效數字)，null或未給為不附加，預設null
 * @param {String} [opt.timeBasis=null] 輸入時間口徑字串'open'(以K線開盤時刻計，同既有)或'span'(計入每根K線之時距，須同時給opt.intervalSec)，給予時附加於策略之settings.timeBasis，null或未給為不附加(等同'open')，預設null
 * @param {Number} [opt.thNumTrade=1] 輸入策略須儲存之最少交易次數數值，預設1
 * @param {Number} [opt.thRWin=0.5] 輸入策略須儲存之最低勝率比例數值，預設0.5
 * @param {Number} [opt.thREquivalentCumuProfitOrLossFinalNormYear=0.15] 輸入策略須儲存之最低最終等效年化盈虧比例數值，預設0.15
 * @param {Function} [opt.funRunStrategyCustom=null] 輸入自訂回測評估async函數，傳入{ott,strategy,funGetSeries}物件，須回傳{summary}且summary至少含numTrade、rWin、uEquityFinal與rEquivalentCumuProfitOrLossFinalNormYear四欄，各欄語義須與runStrategy等值(給opt.unit時須依strategy.settings.unit計每單名義，否則策略檔所記之unit與摘要不一致)；須為策略之決定性函數(同一策略恆得同一摘要)，重複之設計變數組不再呼叫(見上)；回傳之準確性由注入端負責；給予而非函數時throw(訊息為`invalid opt.funRunStrategyCustom: must be a function`，於建立fdData與載入數據之前)，null或未給時採runStrategy，預設null
 * @param {Boolean} [opt.useRunStrategyBeforeSave=false] 輸入存檔前是否重跑一次回測並以其summary重新衍生檔案內容與檔名布林值，注入僅回傳精簡欄位之評估核心時應設true以維持策略檔欄位口徑，重跑之結果未達入庫三門檻、或不優於同檔名之既有策略者不寫檔(見上)，預設false
 * @param {Function} [opt.funRunStrategyCustomBeforeSave=null] 輸入存檔前重跑用之自訂回測async函數，介面同opt.funRunStrategyCustom，僅於opt.useRunStrategyBeforeSave為true時生效；給予而非函數時throw(訊息為`invalid opt.funRunStrategyCustomBeforeSave: must be a function`，不論opt.useRunStrategyBeforeSave為何，時點同上)，null或未給時採runStrategy，預設null
 * @param {Boolean} [opt.useShowLog=false] 輸入是否顯示求解過程log布林值，預設false
 * @param {Object} [opt.provideData=null] 輸入預建之序列提供者物件(介面同w-data-tdprovide：須有buildGetTimeSeriesByTimeRange函數，傳入timeStart與timeEnd，回傳或resolve序列查詢函數)，給予時以之取本次時間窗之序列查詢函數，不再由fdOhlc、fdParam建立與讀檔，其資料須與fdOhlc、fdParam一致且求解期間不變，由呼叫端負責(本套件不檢查；w-data-tdprovide之提供者快取已讀之序列，序列檔更新後須另建提供者)；給予而非物件、無此函數或讀取拋錯時throw(於建立fdData與載入數據之前)，其回傳非函數時亦throw(於建立fdData之後、求解之前)，訊息皆為`invalid opt.provideData: must be an object whose buildGetTimeSeriesByTimeRange returns a function`(不含輸入值；決定回測所讀之序列，不改為自行讀檔)，其拋錯則原樣上拋，null或未給為以fdOhlc、fdParam自建(同既有)，預設null
 * @param {Number|String} [opt.uIni=1000] 輸入研究用本金之有效正數(數字或數字字串，通過即轉為數值)，寫入策略之settings.uIni(只是夠大之名目值，績效以等效年化計)，給予而非有效正數時throw(訊息為`invalid opt.uIni: must be a positive number`)，null或未給為1000，預設1000
 * @param {Object} [opt.unit=null] 輸入基礎單位選項一般物件{rule,buffer,units}(rule為交易規則{stepSize,minQty,minNotional}，各為有效數字或數字字串且大於0，可另含查得時刻與來源等記錄欄；buffer為非負數，null或未給為0.1；units為正整數，null或未給為1；介面同w-trade-backtest之settings.unit)，給予時以w-trade-backtest之buildBaseUnitNotional檢測選項並以價格1試算一次(步長格數超過安全整數或數量與名義超出雙精度範圍即throw；實際價位遠低於1且步長極小、或遠高於1而名義超出雙精度範圍者，於回測時才拋錯)，通過後複製，並以其回傳之轉型後選項(rule三欄、buffer、units皆為數值，未給之buffer與units已補預設，不寫入null)覆蓋副本之對應欄位(本套件不另自行轉換；交易規則之其他欄位原樣保留)，寫入策略之settings.unit(每個策略各一份)，無效時throw(訊息以`invalid opt.unit`起頭、不含輸入值)，null或未給為不使用基礎單位，預設null
 * @returns {Promise} 回傳Promise，resolve為求解結果物件，含bestSolution(最佳解，內有ps設計變數陣列與fitness適應值)、stopMode(觸發停止之機制字串)、stopIteration(停止時之迴圈數)與stopExecutions(停止時之核心分析次數)等欄位
 * @example
 *
 * import ott from 'w-trade-backtest/src/ott.mjs'
 *
 * //keys, 待率定門檻之指標key, 各key於fdParam內須有對應之`${key}.json`
 * let keys = ['price_ohlc_Close_param_ma_1day']
 *
 * let m = await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', './data/ohlc', './data/param', '2022-07-01T00:00:00', '2025-04-08T00:00:00', 'long', keys, './data/strategy', {
 *     thsTp: [1, 2, 3],
 *     thsSl: [1, 2, 3],
 *     useShowLog: true,
 * })
 * console.log(m.bestSolution.fitness)
 * // => 1.0325
 *
 * //可指定演算法並一併給予其求解設定, 縮小族群數與NContiguous即可快速試算
 * let mQuick = await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', './data/ohlc', './data/param', '2022-07-01T00:00:00', '2025-04-08T00:00:00', 'long', keys, './data/strategy', {
 *     thsTp: [1, 2, 3],
 *     thsSl: [1, 2, 3],
 *     methodOml: 'PSO',
 *     Np: 8, //PSO之粒子數, 預設40
 *     NContiguous: 5, //最佳解連續未更新次數上限, 預設100
 * })
 * console.log(mQuick.stopMode)
 * // => 'stop by iContinue[5] >= NContiguous[5]'
 * console.log(mQuick.stopExecutions) //核心分析次數, 較預設設定大幅減少, 因求解為隨機故每次不同
 * // => 357
 *
 * //依交易所之最小可下單數量定每單名義(基礎單位), 研究用本金10000; 交易規則可另記查得時刻與來源(回測不讀, 原樣落地); 數值亦可給數字字串(落地時轉為數值)
 * let mUnit = await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', './data/ohlc', './data/param', '2022-07-01T00:00:00', '2025-04-08T00:00:00', 'long', keys, './data/strategy', {
 *     thsTp: [1, 2, 3],
 *     thsSl: [1, 2, 3],
 *     uIni: 10000,
 *     unit: { rule: { stepSize: 0.001, minQty: 0.001, minNotional: 50, asOf: '2026-01-01T00:00:00', source: 'exchangeInfo' }, buffer: 0.1, units: 1 },
 * })
 * console.log(mUnit.stopMode) //策略檔之settings另含uIni 10000與unit(補齊buffer與units), summary之uTradeAllMax為實際名義
 * // => 'stop by iContinue[100] >= NContiguous[100]'
 *
 * //自訂門檻格點(-3至3、步長0.2; 以整數相除產生使各點即十進位值)與交易次數級距之下界(交易次數少之週期, 例如日線)
 * let mGrid = await estimKeys(ott, 'btc', 'BTCUSDT', '1day', './data/ohlc', './data/param', '2022-07-01T00:00:00', '2025-04-08T00:00:00', 'long', keys, './data/strategy', {
 *     thsTp: [1, 2, 3],
 *     thsSl: [1, 2, 3],
 *     thsCond: Array.from({ length: 31 }, (v, i) => (i - 15) / 5), //[-3, -2.8, ..., 3]
 *     levelNumTradeBounds: [1, 3, 6, 10, 20, 40],
 * })
 * console.log(mGrid.stopMode) //入庫策略之conds門檻皆為thsCond之一, levelNumTrade為不大於交易次數之最大下界, tkid另帶'@1,3,6,10,20,40'
 * // => 'stop by iContinue[100] >= NContiguous[100]'
 *
 * //每根K線之秒數與時間口徑(需w-trade-backtest >= 1.1.43), 'span'依實際時點計持倉天數與回測天數
 * let mTime = await estimKeys(ott, 'btc', 'BTCUSDT', '1day', './data/ohlc', './data/param', '2022-07-01T00:00:00', '2025-04-08T00:00:00', 'long', keys, './data/strategy', {
 *     thsTp: [1, 2, 3],
 *     thsSl: [1, 2, 3],
 *     intervalSec: 86400,
 *     timeBasis: 'span',
 * })
 * console.log(mTime.stopMode) //策略檔之settings於既有鍵之後另含intervalSec 86400與timeBasis 'span'
 * // => 'stop by iContinue[100] >= NContiguous[100]'
 *
 * //同一行程內多次求解共用預建之序列提供者(以同一fdOhlc、fdParam建立; 序列檔只讀一次, 各次之時間窗仍由timeStart、timeEnd決定)
 * import dataProvide from 'w-data-tdprovide'
 * let provideData = dataProvide('./data/ohlc', './data/param')
 * let mShared = await estimKeys(ott, 'btc', 'BTCUSDT', '4hr', './data/ohlc', './data/param', '2022-07-01T00:00:00', '2025-04-08T00:00:00', 'long', keys, './data/strategy', {
 *     thsTp: [1, 2, 3],
 *     thsSl: [1, 2, 3],
 *     provideData,
 * })
 * console.log(mShared.stopMode) //策略檔與未給provideData者相同
 * // => 'stop by iContinue[100] >= NContiguous[100]'
 *
 */
let estimKeys = async (ott, name, symbol, interval, fdOhlc, fdParam, timeStart, timeEnd, mode, keys, fdData, opt = {}) => {

    if (!isestr(name)) {
        throw new Error('invalid name: must be a non-empty string')
    }
    if (!isestr(symbol)) {
        throw new Error('invalid symbol: must be a non-empty string')
    }
    if (!isestr(interval)) {
        throw new Error('invalid interval: must be a non-empty string')
    }
    if (!isestr(fdOhlc)) {
        throw new Error('invalid fdOhlc: must be a non-empty string')
    }
    if (!isestr(fdParam)) {
        throw new Error('invalid fdParam: must be a non-empty string')
    }
    if (!isestr(timeStart)) {
        throw new Error('invalid timeStart: must be a non-empty string')
    }
    if (!isestr(timeEnd)) {
        throw new Error('invalid timeEnd: must be a non-empty string')
    }
    if (mode !== 'long' && mode !== 'short') {
        throw new Error(`invalid mode: must be 'long' or 'short'`)
    }
    if (!isearr(keys)) {
        throw new Error('invalid keys: must be a non-empty array')
    }
    if (keys.some((key) => typeof key === 'string' && `${key}${cont.dlmSeps}`.indexOf(cont.dlmSeps) !== key.length)) { //tid以分隔字串串接mode與各key, 含之(或結尾與其後之分隔字串相連成之)者無法由tid還原各key
        throw new Error(`invalid keys: must not contain the separator '${cont.dlmSeps}'`)
    }

    //tid, 由keys串接後剔除`${name}_`、`${interval}_`並縮寫而得; 分隔字串可能於剔除與縮寫後才出現, 故另以實際產生之tid判: 依分隔字串切開須恰為mode與各key各自剔除與縮寫者(段數不符, 或段數相符而切錯位置者, 皆無法由tid還原)
    let tid = genTid(name, interval, mode, keys)
    if (!isEqual(tid.split(cont.dlmSeps), [mode, ...map(keys, (key) => abbrId(join([key]), name, interval))])) {
        throw new Error(`invalid keys: must not contain the separator '${cont.dlmSeps}'`)
    }
    chkFdData(fdData)
    fdData = path.resolve(fdData) //於呼叫當時定案: 策略檔於求解途中才寫, 其間工作目錄可能已切換

    //optReader, opt之各鍵只讀取一次(本函數與傳給最佳化函數者皆取讀得之值)
    let optReader = buildOptReader(opt)
    let readOpt = optReader.read

    let methodOml = readOpt('methodOml', '')
    if (methodOml !== 'RGA' && methodOml !== 'DE' && methodOml !== 'HS' && methodOml !== 'PSO' && methodOml !== 'ACO') {
        methodOml = 'PSO' //非五者之一時採PSO, 使solve.methodOml記錄實際採用之演算法
    }

    //thsTp, thsSl, 止盈止損候選(百分比), 未給(null或undefined)時為1至10(同既有); 給予者影響下單之金額與回測結果, 須為有效候選(見parseThsPct), 無效即throw(不改用預設), 於建立fdData與載入數據之前; 通過者轉為數值後使用與落地(檢測之值即使用之值)
    let thsTp = parseThsPct(readOpt('thsTp'), 'opt.thsTp')
    if (thsTp === null) {
        thsTp = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    }
    let thsSl = parseThsPct(readOpt('thsSl'), 'opt.thsSl')
    if (thsSl === null) {
        thsSl = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    }

    //thNumTrade, thRWin, thREquivalentCumuProfitOrLossFinalNormYear, 入庫之篩選門檻, 無效時改用預設(跨套件規格K3, 不影響下單金額)
    let thNumTrade = readOpt('thNumTrade')
    if (!isnum(thNumTrade)) {
        thNumTrade = 1
    }
    let thRWin = readOpt('thRWin')
    if (!isnum(thRWin)) {
        thRWin = 0.5
    }
    let thREquivalentCumuProfitOrLossFinalNormYear = readOpt('thREquivalentCumuProfitOrLossFinalNormYear')
    if (!isnum(thREquivalentCumuProfitOrLossFinalNormYear)) {
        thREquivalentCumuProfitOrLossFinalNormYear = 0.15
    }

    //readFun, 收函數之選項: 未給(null或undefined)為null, 給了而非函數即throw(不改用官方回測: 否則求解所用之評估核心與呼叫端之意圖不符而無人察覺), 訊息不含輸入值
    let readFun = (key) => {
        let f = readOpt(key)
        if (f !== null && !isfun(f)) {
            throw new Error(`invalid opt.${key}: must be a function`)
        }
        return f
    }

    //funRunStrategyCustom, funRunStrategyCustomBeforeSave, 評估核心與存檔前重跑之函數, 未給時採runStrategy; 後者不論useRunStrategyBeforeSave皆檢測
    let funRunStrategyCustom = readFun('funRunStrategyCustom')
    let useRunStrategyBeforeSave = readOpt('useRunStrategyBeforeSave')
    if (!isbol(useRunStrategyBeforeSave)) {
        useRunStrategyBeforeSave = false
    }
    let funRunStrategyCustomBeforeSave = readFun('funRunStrategyCustomBeforeSave')
    let useShowLog = readOpt('useShowLog')

    //uIni, 研究用本金(寫入策略之settings.uIni), 未給時為1000(同既有); 給予者須為有效正數(數字或數字字串), 通過即轉為數值使用(檢測之值即使用之值), 無效即throw(不改用預設, 否則策略檔所記之本金與呼叫端之意圖不符而無人察覺), 訊息不含輸入值
    let uIni = readOpt('uIni')
    if (uIni === null) {
        uIni = 1000
    }
    else {
        if (!isenum(uIni, { gt: 0 })) {
            throw new Error(`invalid opt.uIni: must be a positive number`)
        }
        uIni = cdbl(uIni)
    }

    //unit, 基礎單位選項{rule,buffer,units}(寫入策略之settings.unit, 由w-trade-backtest依基礎單位定每單名義), 未給時為null(同既有, 每單名義為uTrade)
    //  給予時先複製(各欄位僅讀取一次, 其後檢測與轉換皆用此副本, 檢測之值即使用之值),
    //  以w-trade-backtest之buildBaseUnitNotional檢測(與回測各路徑檢測settings.unit者同一函數; 無效即throw, 於載入數據之前), 並取其回傳之轉型後選項(rule三欄、buffer、units為數值, null或未給之buffer與units已補預設, 不寫入null)覆蓋副本之對應欄位, 使策略檔記錄實際採用之數值
    let unit = readOpt('unit')
    let unitKey = null //基礎單位選項之識別字串(buildBaseUnitNotional之key, 同key即同口徑), 供同tkid覆寫前比對新舊口徑
    if (unit !== null) {
        if (!isobj(unit)) {
            throw new Error(`invalid opt.unit: must be an object`)
        }
        unit = cloneDeep(unit)
        let bu = buildBaseUnitNotional(unit, 'opt.unit') //須為一般物件、rule三欄與buffer、units有效(數字或數字字串), 並以價格1試算一次; 無效時throw(訊息以`invalid opt.unit`起頭, 不含輸入值)
        unitKey = bu.key
        //以回測套件轉型後之選項(bu.unit: rule三欄、buffer、units皆為數值, 未給之buffer與units已補預設)覆蓋副本之對應欄位, 本套件不另自行轉換; 其餘欄位(交易規則之查得時刻與來源等記錄欄)原樣保留
        Object.assign(unit.rule, bu.unit.rule)
        unit.buffer = bu.unit.buffer
        unit.units = bu.unit.units
    }

    //thsCond, 條件門檻之格點(各key共用, '>'與'<'兩組相同), 未給時為null(同既有, 格點為rang(-thLim,thLim,thLim*20)); 給予者檢測、轉為數值並編碼為設計變數之可用值, 無效即throw(於載入數據之前)
    let rThsCond = parseThsCond(readOpt('thsCond'))
    let thsCond = rThsCond === null ? null : rThsCond.ths
    let mapCond = rThsCond === null ? null : rThsCond.mapCond

    //levelNumTradeBounds, 交易次數級距之下界, 未給時為null(同既有, 採calcLevelNumTrade之預設級距); 給予者檢測並轉為數值, 無效即throw(於載入數據之前)
    let levelNumTradeBounds = parseLevelNumTradeBounds(readOpt('levelNumTradeBounds'), 'opt.levelNumTradeBounds')

    //optFn, genStrategyFileName之設定(級距設定須與tkid一致)
    let optFn = { levelNumTradeBounds }

    //intervalSec, timeBasis, 每根K線之秒數與時間口徑(名稱與w-trade-backtest之settings同), 未給時皆為null(同既有, settings不附加);
    //  給予任一者時以w-trade-backtest(>=1.1.43)之parseBarTime檢測(與回測各路徑檢測settings.intervalSec、settings.timeBasis者同一函數; 無效即throw, 於載入數據之前), 只把有給之鍵(其回傳之轉換後之值)附加於策略之settings
    let intervalSec = readOpt('intervalSec')
    let timeBasis = readOpt('timeBasis')
    let settingsTime = null //附加於策略settings之時間口徑鍵(只含有給者; 鍵序intervalSec、timeBasis)
    if (intervalSec !== null || timeBasis !== null) {
        let bt = parseBarTime({ intervalSec, timeBasis }, 'opt') //無效時throw(訊息為`invalid opt.intervalSec: …`或`invalid opt.timeBasis: …`, 不含輸入值)
        settingsTime = {} //寫入之值以parseBarTime回傳之轉型值為準(intervalSec為數值)
        if (intervalSec !== null) {
            settingsTime.intervalSec = bt.intervalSec
        }
        if (timeBasis !== null) {
            settingsTime.timeBasis = bt.timeBasis
        }
    }
    let timeKey = timeKeyOf(settingsTime) //本次之時間口徑, 未給為'open'

    //provideData, 序列提供者: 給opt.provideData時沿用呼叫端預建者(不再由fdOhlc、fdParam建立與讀檔), 給了而無效即throw(見parseProvideData, 於建立fdData與載入數據之前); 未給時同既有
    let rProvideData = parseProvideData(readOpt)
    let provideData = null
    let buildGetTimeSeriesByTimeRange = null
    if (rProvideData !== null) {
        provideData = rProvideData.provideData
        buildGetTimeSeriesByTimeRange = rProvideData.buildGetTimeSeriesByTimeRange
    }
    else {
        provideData = dataProvide(fdOhlc, fdParam)
        buildGetTimeSeriesByTimeRange = provideData.buildGetTimeSeriesByTimeRange
    }

    //timeStart, timeEnd之格式, 自建提供者時以同一判定(wsemi之istime)與訊息先於建立fdData拒絕(w-data-tdprovide於取序列時才檢, 其時資料夾已建立); 給opt.provideData者由該提供者決定收拒, 不替它拒絕
    if (rProvideData === null) {
        each({ timeStart, timeEnd }, (t, k) => {
            if (!istime(t)) {
                throw new Error(`invalid ${k}: must be a time string YYYY-MM-DDTHH:mm:ss`)
            }
        })
    }

    //fdData, 儲存策略資料夾, 由呼叫端指定, 不存在則建立; 無法作為資料夾使用即throw(於載入數據之前)
    ensureFdData(fdData)

    //funGetSeries, 每次呼叫各建一個(時間窗由本次之timeStart、timeEnd決定); 給opt.provideData者其回傳須為函數, 否則throw(同上之訊息; 須呼叫才知, 故於建立fdData之後、求解之前)
    let funGetSeries = await buildGetTimeSeriesByTimeRange.call(provideData, timeStart, timeEnd)
    if (rProvideData !== null && !isfun(funGetSeries)) {
        throw new Error(MSG_PROVIDE_DATA)
    }

    //vdir, 添加平移值方便後續判識方向
    let thLim = 2
    let vdir = thLim * 5

    //dps
    let dps = []
    let idx = 0 //額外(非conds)設計變數之個數
    if (true) {

        //dps, 止損門檻與增量
        if (true) {
            let values

            //掛單止損門檻(%), 對應 xs[0] = rStopLoss
            values = thsSl
            values = map(values, (v) => {
                return v / 100
            })
            // console.log('values', values)
            dps.push({
                values,
                n: size(values),
            })
            idx++

            //掛單止盈門檻(%), 對應 xs[1] = rTakeProfit
            values = thsTp
            values = map(values, (v) => {
                return v / 100
            })
            // console.log('values', values)
            dps.push({
                values,
                n: size(values),
            })
            idx++

            // //每次下單金額(USDT), 因等效年化報酬都是會基於最大持倉去計算, 故下單金額與最大持倉成正比, 故不再須視為參數之一
            // values = [1]
            // // console.log('values', values)
            // dps.push({
            //     values,
            //     n: size(values),
            // })
            // idx++

        }

        //dps, 基於keys
        each(keys, () => {

            //給opt.thsCond時, 可用值為其編碼('>'組為各格點+vdir、'<'組為各格點-vdir, 見parseThsCond), 每個key各一份副本
            if (rThsCond !== null) {
                dps.push({
                    values: [...rThsCond.values],
                    n: size(rThsCond.values),
                })
                return
            }

            //大於條件
            // let valuesU_fine = rang(0.01, 0.10, 9) //細粒度小尺度區: [0.01, 0.10] step 0.01 (10 點, 給 absP99 < 0.1 的 115 個小尺度 keyOut)
            // let valuesU_main = rang(0.15, 2.0, 37) //主區: [0.15, 2.0] step 0.05 (38 點)
            // let valuesU = [...valuesU_fine, ...valuesU_main] //合計 48 點
            let valuesU = rang(-thLim, thLim, thLim * 20)
            valuesU = map(valuesU, (v) => {
                return v + vdir //添加vdir使全部解皆>0, 方便後續判識轉換
            })

            //小於條件
            // let valuesL_main = rang(-2.0, -0.15, 37) //主區: [-2.0, -0.15] step 0.05 (38 點)
            // let valuesL_fine = rang(-0.10, -0.01, 9) //細粒度小尺度區: [-0.10, -0.01] step 0.01 (10 點, 給 absP99 < 0.1 的 115 個小尺度 keyOut)
            // let valuesL = [...valuesL_main, ...valuesL_fine] //合計 48 點
            let valuesL = rang(-thLim, thLim, thLim * 20)
            valuesL = map(valuesL, (v) => {
                return v - vdir //添加-vdir使全部解皆<0, 方便後續判識轉換
            })

            //values
            let values = [
                ...valuesU,
                ...valuesL,
            ]

            //push
            dps.push({
                values,
                n: size(values),
            })

        })

    }

    //readBasisOld, 既有策略檔settings之口徑{unitKey,timeKey}(內部用), 任一無法解讀即throw(無法比較即不得以新解取代既有策略):
    //  settings須為一般物件; unit缺或null為未用基礎單位(unitKey為null), 有值者須可由buildBaseUnitNotional解析, 其key為轉型後之交易規則三欄、緩衝與單位數(同key即同口徑; 查得時刻與來源等記錄欄不計, 數字字串與數字之同值為同);
    //  時間口徑依timeKeyOf, 無法解讀者(其回傳null)同上
    let readBasisOld = (settingsOld) => {
        if (!isobj(settingsOld)) {
            throw errStrategyOld()
        }
        let timeKeyOld = timeKeyOf(settingsOld)
        if (timeKeyOld === null) {
            throw errStrategyOld()
        }
        let unitKeyOld = null
        let unitOld = get(settingsOld, 'unit', null)
        if (unitOld !== null) {
            try {
                unitKeyOld = buildBaseUnitNotional(unitOld, 'unit').key
            }
            catch (err) {
                throw errStrategyOld()
            }
        }
        return { unitKey: unitKeyOld, timeKey: timeKeyOld }
    }

    //isPass, 交易次數、勝率與等效年化盈虧是否滿足入庫三門檻(評估核心之結果與存檔前重跑之結果各判一次)
    let isPass = (numTrade, rWin, rEquivalentCumuProfitOrLossFinalNormYear) => {
        return (
            numTrade >= thNumTrade &&
            rWin >= thRWin &&
            // rCumuProfitOrLossFinal > 0 &&
            // rTradeAllMax <= 0.8 &&
            // rEquivalentCumuProfitOrLossFinal >= 0.3 &&
            rEquivalentCumuProfitOrLossFinalNormYear >= thREquivalentCumuProfitOrLossFinalNormYear //單策略等效年化報酬率之限制, 不能給太高
        )
    }

    //checkSavable, 檢查指定檔名處是否可寫入策略(同步函數, 與其後之寫入置於同一段同步程式, 其間不會插入本行程之其他工作): 不可寫入回傳null, 可寫入回傳寫入成功後須印之日誌(console.log之引數陣列, 無者為空陣列); 本函數不印(寫入可能失敗, 由寫入者於成功後印);
    //  無舊檔為可寫入;
    //  舊檔存在而讀不出可比較之內容(讀取失敗、非json物件、settings之口徑無法解讀, 或須比較時舊等效年化盈虧無法解讀)者throw, 不覆寫(見readStrategyOld、readBasisOld、chkRatioOld);
    //  舊檔身分(tkid/name/interval)或指標keys與本次不一致代表雜湊碰撞, 直接throw以避免無聲覆寫;
    //  舊檔與本次之基礎單位口徑或時間口徑不同(新舊口徑混存, 等效年化不可比較)為可寫入(以本次口徑覆寫, 日誌為警告);
    //  新等效年化盈虧較佳時為可寫入(原地覆寫), 否則不可寫入(保留既有較佳者)
    //lbEq, 本次呼叫已知之各策略檔(fpStrategy)之等效年化盈虧(p2r後之值), 供覆寫前之比較免重讀檔:
    //  只記「舊檔身分與本次一致、口徑與本次相同、舊值可解讀」時讀得之舊值(即下方比較所用者), 或本次寫入該檔之值(本次寫入者之身分與口徑必與本次相同; 值取自寫出之摘要, 不可解讀者刪除, 其後照舊讀檔);
    //  同一檔名必為同一tkid(檔名為tkid之純函數), 故其後同檔名之比較, 身分與口徑之判斷結果不變, 只餘等效年化之比較
    let lbEq = new Map()

    let checkSavable = (fpStrategy, fnStrategy, tkid, rEquivalentCumuProfitOrLossFinalNormYearNew) => {

        //check, 本次已知此檔之等效年化盈虧不低於新值者, 新值不可能較佳, 免重讀檔直接判為不可寫入(與讀檔比較之結果相同: 此檔之值只因本次寫入或他寫入者寫入較佳者而改變, 見WS-PF-03)
        if (lbEq.has(fpStrategy) && !(rEquivalentCumuProfitOrLossFinalNormYearNew > lbEq.get(fpStrategy))) {
            return null
        }

        //dataOld, 無同檔名策略為null; 存在而讀不出策略內容者throw(不覆寫無法比較之既有策略)
        let dataOld = readStrategyOld(fpStrategy)

        //check, 無同檔名策略, 新出現須儲存
        if (dataOld === null) {
            return []
        }

        //覆寫前驗證舊檔身分與本次一致, 不一致代表雜湊碰撞, 直接throw以避免無聲覆寫
        let tkidOld = get(dataOld, 'tkid', '')
        let nameOld = get(dataOld, 'name', '')
        let intervalOld = get(dataOld, 'interval', '')
        if ((isestr(tkidOld) && tkidOld !== tkid) || (isestr(nameOld) && nameOld !== name) || (isestr(intervalOld) && intervalOld !== interval)) {
            throw new Error('hash collision: the existing strategy file has a different tkid, name or interval')
        }

        //覆寫前驗證舊檔之指標keys與本次相同: tid由keys縮寫而得(剔除`${name}_`、`${interval}_`等樣式), 縮寫後相同而keys不同者其tkid與檔名皆同, 只比tkid、name、interval看不出, 會以等效年化互相覆寫而不報錯;
        //  keys不同代表雜湊碰撞(同上), 直接throw(訊息為固定文字); 舊檔無keys(非陣列, 如舊版所存)者同上列各欄之寬鬆處理, 不比對
        let keysOld = get(dataOld, 'keys', null)
        if (Array.isArray(keysOld) && !isEqual(keysOld, keys)) {
            throw new Error('hash collision: the existing strategy file has different keys')
        }

        //basisOld, 舊檔之口徑, 先全部解讀(任一無法解讀即throw)再判是否不同
        let basisOld = readBasisOld(get(dataOld, 'settings', null))

        //check, 新舊基礎單位口徑不同(一方有一方無, 或交易規則、緩衝、單位數不同)則等效年化不可比較, 以本次口徑覆寫, 日誌警告(不帶值, 只帶檔名)
        if (basisOld.unitKey !== unitKey) {
            return [`警告: 既有策略與本次之基礎單位口徑不同, 以本次口徑覆寫(不比較等效年化)`, fnStrategy]
        }

        //check, 新舊時間口徑不同(缺timeBasis等同'open', 'open'時不計intervalSec; 'span'與'open'或'span'之intervalSec不同)則等效年化不可比較, 以本次口徑覆寫, 日誌警告(不帶值, 只帶檔名)
        if (basisOld.timeKey !== timeKey) {
            return [`警告: 既有策略與本次之時間口徑不同, 以本次口徑覆寫(不比較等效年化)`, fnStrategy]
        }

        //rEquivalentCumuProfitOrLossFinalNormYearOld, 舊值無法解讀者throw(不以0代之而覆寫)
        let vOld = get(dataOld, 'summary.rEquivalentCumuProfitOrLossFinalNormYear', null)
        chkRatioOld(vOld)
        let rEquivalentCumuProfitOrLossFinalNormYearOld = p2r(vOld)
        lbEq.set(fpStrategy, rEquivalentCumuProfitOrLossFinalNormYearOld)

        //check, 出現更好的等效盈虧比例, 原地覆寫
        if (rEquivalentCumuProfitOrLossFinalNormYearNew > rEquivalentCumuProfitOrLossFinalNormYearOld) {
            return [`覆寫較差策略...`, `${rEquivalentCumuProfitOrLossFinalNormYearNew} > ${rEquivalentCumuProfitOrLossFinalNormYearOld}`, fpStrategy]
        }

        //新等效盈虧未較佳, 不寫入
        return null
    }

    //ifun, fitnessMin
    let ifun = 0
    let fitnessMin = 1e20

    //memoFit, 本次呼叫已評估完成之設計變數組(keyOfXs之精確鍵)之結果{fitness(評估核心之適應值, 未經存檔前重跑), pass(是否滿足入庫三門檻), fp(覆寫前之比較所用之策略檔路徑: 有存檔前重跑者為依評估核心之摘要所得者, 無重跑者為依寫出之摘要所得者), rNew(其等效年化盈虧, 來源同fp), brief(日誌摘要, 僅useShowLog且pass時)}:
    //  評估核心須為策略之決定性函數(同一策略恆得同一摘要, 見WS-PF-01), 故同一設計變數組之策略、摘要、適應值與檔名皆同; 重複者依WS-PF-02直接回傳, 不再評估、不嘗試寫檔
    let memoFit = new Map()

    //fun
    let fun = async (xs) => {
        //xs: 各元素為整數指標, 代表key所使用的conds

        ifun++

        //memo, 重複之設計變數組: 未達入庫門檻者, 或達門檻而本次已知其檔之等效年化盈虧不低於新值者(覆寫前比較必判不可寫入, 見checkSavable), 既有流程不寫檔且回傳評估核心之適應值, 故直接回傳之(達門檻者照記'可用參數組'之日誌);
        //  其餘(達門檻而此檔之值未知或低於新值)照常評估(同既有, 含存檔前重跑與寫檔)
        let kXs = keyOfXs(xs)
        let mm = kXs === null ? undefined : memoFit.get(kXs)
        if (mm !== undefined) {
            if (!mm.pass) {
                return mm.fitness
            }
            if (lbEq.has(mm.fp) && !(mm.rNew > lbEq.get(mm.fp))) {
                if (useShowLog) {
                    console.log(ifun, '可用參數組', mm.brief)
                }
                return mm.fitness
            }
        }

        //rStopLoss, rTakeProfit, 用lodash之round: 以十進位字串進位, 13.95%為0.14; wsemi之round以浮點數相乘, 同值得0.139, 兩者不可互換
        let rStopLoss = xs[0] //止損
        rStopLoss = round(rStopLoss, 3)
        let rTakeProfit = xs[1] //止盈
        rTakeProfit = round(rTakeProfit, 3)
        let uTrade = 1 //原本使用xs[2]

        //conds
        let conds = map(keys, (key, i) => {

            //ix
            let ix = i + idx

            //x
            let x = get(xs, ix, null)

            //dec, 給opt.thsCond時由可用值查回{sym,th}(th為格點原值)
            let dec = null
            if (x !== null && mapCond !== null) {
                dec = mapCond.has(x) ? mapCond.get(x) : null
            }

            //check, 給opt.thsCond時解值須為其可用值之一
            if (x === null || (mapCond !== null && dec === null)) {
                console.log('xs', xs)
                console.log('ix', ix)
                console.log('key', key)
                console.log('i', i)
                throw new Error(`invalid x`)
            }

            //sym, th, 給opt.thsCond時取查回之格點原值, 否則扣除平移值並取至小數3位(同既有)
            let sym = ''
            let th = null
            if (dec !== null) {
                sym = dec.sym
                th = dec.th
            }
            else if (x < 0) {
                sym = '<'
                th = x + vdir
                th = wround(th, 3) //門檻小數位要夠多, 否則切細會被抹去
            }
            else {
                sym = '>'
                th = x - vdir
                th = wround(th, 3) //門檻小數位要夠多, 否則切細會被抹去
            }

            return {
                key,
                sym,
                th,
            }
        })
        // console.log(ifun, 'conds', conds)

        //sid
        let sid = genSid(name, interval, mode, conds)
        // console.log('sid', sid)

        //strategy
        let strategy = {

            tid,
            sid,

            name,
            symbol,
            interval,

            keyOhlc: `${name}_price_${interval}`, //OHLC數據

            mode,

            conds,

            settings: {
                uIni, //初始資金(USDT), 研究用本金, 未給opt.uIni時為1000
                uTrade, //每次下單金額(USDT), 給unit時回測不讀取
                rTakeProfit, //止盈
                rStopLoss, //止損
                rFee: 0.0005, //手續費
            },

        }
        if (unit !== null) {
            strategy.settings.unit = cloneDeep(unit) //基礎單位選項(含交易規則與緩衝), 隨策略檔落地; 每個策略各一份, 評估核心就地改動不影響其他候選
        }
        if (settingsTime !== null) {
            each(settingsTime, (v, k) => {
                strategy.settings[k] = v //時間口徑(intervalSec、timeBasis; 只有給了之鍵), 接於既有鍵之後, 隨策略檔落地, 回測與重放依之
            })
        }

        //runStrategy
        let r = null
        if (funRunStrategyCustom !== null) {
            r = await funRunStrategyCustom({ ott, strategy, funGetSeries })
        }
        else {
            r = await runStrategy(ott, strategy, funGetSeries)
        }
        // console.log(ifun, 'summary', r.summary)

        //rEquivalentCumuProfitOrLossFinalNormYear
        let rEquivalentCumuProfitOrLossFinalNormYear = p2r(r.summary.rEquivalentCumuProfitOrLossFinalNormYear)

        //rWin
        let rWin = p2r(r.summary.rWin)

        //genRes, 由摘要衍生策略檔之全部欄位
        let genRes = (summary) => {

            //fitness
            let fitness = calcFitness(strategy.settings, summary)

            //numTrade
            let numTrade = cint(summary.numTrade)

            //levelNumTrade, 未給opt.levelNumTradeBounds時為預設級距(同既有)
            let levelNumTrade = calcLevelNumTrade(numTrade, { levelNumTradeBounds })

            //tkid, 給opt.levelNumTradeBounds時級距段另帶級距設定(未給時為`${tid}:${levelNumTrade}`, 同既有)
            let tkid = `${tid}:${tagLevelNumTrade(levelNumTrade, levelNumTradeBounds)}`

            return {

                ...strategy,

                tkid,
                numTrade,
                levelNumTrade,
                keys,

                summary,

                fitness,

                solve: {
                    timeStart,
                    timeEnd,
                    methodOml,
                    thNumTrade,
                    thRWin,
                    thREquivalentCumuProfitOrLossFinalNormYear,
                    thsTp,
                    thsSl,
                    ...(thsCond === null ? {} : { thsCond }), //給opt.thsCond時才記(轉為數值之格點), 未給者不記(同既有)
                    ...(levelNumTradeBounds === null ? {} : { levelNumTradeBounds }), //給opt.levelNumTradeBounds時才記(轉為數值之下界), 未給者不記(同既有)
                    //timeSolved, 求解時間於要寫檔時才取(接於solve之末鍵, 見writeStrategy之前), 不寫檔之評估不呼叫ott()
                },

            }
        }

        //res, 除策略本體與summary、fitness外, 落地tkid、levelNumTrade、keys與solve使欄位自足, 識別與求解條件不依賴檔名
        let res = genRes(r.summary)
        //  console.log(ifun, res)

        //fitnessCore, 評估核心之適應值: 回傳給最佳化函數者一律為此值(存檔前重跑不改之, 同一設計變數組恆得同一適應值), 重複之設計變數組亦回傳之(見memoFit)
        let fitnessCore = res.fitness

        //resBrief, 日誌摘要, 只供useShowLog之日誌, 故只在useShowLog時組(不組時不讀summary之其餘欄位)
        let resBrief = null
        if (useShowLog) {

            //kTrade, vTrade, 日誌之下單金額欄: 未給unit時為每次下單金額(uTrade), 給unit時各單名義依基礎單位而異(不讀uTrade), 改顯示summary可得之最大持倉名義(缺時為空字串)
            let kTrade = '每次下單金額'
            let vTrade = res.settings.uTrade
            if (unit !== null) {
                kTrade = '最大持倉名義(基礎單位)'
                vTrade = get(res.summary, 'uTradeAllMax', '')
            }

            resBrief = {

                '方向': res.mode,
                [kTrade]: vTrade,
                '止盈': dig(res.settings.rTakeProfit * 100, 1) + '%',
                '止損': dig(res.settings.rStopLoss * 100, 1) + '%',
                // '最大持倉金額': res.summary.uTradeAllMax,
                '最大持倉比例': res.summary.rTradeAllMax,
                '交易次數': res.summary.numTrade,
                '最大回撤率': res.summary.rDrawdownMax,
                '勝率': res.summary.rWin,
                '夏普值': dig(res.summary.rSharpe, 4),
                '最終盈虧': res.summary.rCumuProfitOrLossFinal,
                '最終等效盈虧': res.summary.rEquivalentCumuProfitOrLossFinal,
                '最終等效年化盈虧': res.summary.rEquivalentCumuProfitOrLossFinalNormYear,

                'fitness': res.fitness,

            }
            // console.log(ifun, resBrief)

        }

        //update fitnessMin
        if (fitnessMin > res.fitness) {

            if (useShowLog) {
                console.log(ifun, '更新最佳解', resBrief)
            }

            //update
            fitnessMin = res.fitness

        }

        //pass, 評估核心之結果是否滿足入庫三門檻
        let pass = isPass(res.numTrade, rWin, rEquivalentCumuProfitOrLossFinalNormYear)

        //fpCore, rCore, 供重複之設計變數組判斷(見memoFit)之策略檔路徑與等效年化盈虧: 有存檔前重跑者為評估核心之摘要所得者(即下方預查所用者), 無重跑者為寫出之摘要所得者(即寫入前之比較所用者)
        let fpCore = null
        let rCore = null

        //儲存可用參數組
        if (pass) {

            if (useShowLog) {
                console.log(ifun, '可用參數組', resBrief)
            }

            //b, 是否續行寫入; 須存檔前重跑者先以評估核心之值預查, 已有不較差之同檔名策略者即不重跑(舊檔讀不出可比較之內容時throw; 只用於略過重跑)
            let b = true
            if (useRunStrategyBeforeSave) {

                //檔名為tkid之純函數, 故可直接組出檔名查詢既有策略, 不需列舉全庫
                let fnStrategy = genStrategyFileName(name, interval, mode, keys, strategy.settings, r.summary, optFn)
                fpCore = path.resolve(fdData, fnStrategy)
                rCore = rEquivalentCumuProfitOrLossFinalNormYear
                b = checkSavable(fpCore, fnStrategy, res.tkid, rCore) !== null

                //重跑, 落地之內容、檔名、入庫三門檻與優劣比較皆以重跑之summary為準(評估核心與重跑之結果可能不同, 含跨級距)
                if (b) {
                    if (funRunStrategyCustomBeforeSave !== null) {
                        r = await funRunStrategyCustomBeforeSave({ ott, strategy, funGetSeries })
                    }
                    else {
                        r = await runStrategy(ott, strategy, funGetSeries)
                    }
                }

            }

            if (b) {

                //summary, 欲寫入之摘要(有重跑者為重跑所得, 無重跑者為評估核心所得)先轉為寫出後讀回之內容; 其下之衍生欄位、檔名、三門檻、優劣比較、寫出與lbEq皆由它而來, 不再讀記憶體內之原物件
                //  (原物件可帶toJSON或存取器, 其值可能與寫出者不同: 各判斷若取自原物件, 會以較差者覆寫較佳者, 或寫出未達門檻者); 無法序列化者於此throw(寫入失敗之訊息)
                let summary = summaryAsWritten(r.summary)

                //res, 檔內全部衍生欄位由summary重新衍生, 確保檔案內容同源一致
                res = genRes(summary)

                //fnStrategy, fpStrategy, 檔名級距與檔內同源
                let fnStrategy = genStrategyFileName(name, interval, mode, keys, strategy.settings, summary, optFn)
                let fpStrategy = path.resolve(fdData, fnStrategy)

                //rCmp, 與既有同檔名策略比較之等效年化盈虧
                let rCmp = p2r(summary.rEquivalentCumuProfitOrLossFinalNormYear)

                if (!useRunStrategyBeforeSave) {
                    fpCore = fpStrategy
                    rCore = rCmp
                }

                //logs, 寫入前之比較(存在檢查、身分驗證、優劣比較)與寫入: 於同一段同步程式內讀舊檔、比較、寫入, 重跑期間他寫入者寫入之較佳策略不被覆寫; 未達入庫門檻者不寫, 不可寫入者為null
                let logs = null
                if (isPass(res.numTrade, p2r(summary.rWin), rCmp)) {
                    logs = checkSavable(fpStrategy, fnStrategy, res.tkid, rCmp)
                }
                if (logs !== null) {

                    //timeSolved, 求解時間(取自注入之ott, 接於solve之末鍵)
                    res.solve.timeSolved = ott().format('YYYY-MM-DDTHH:mm:ss')

                    //writeStrategy, 寫暫存檔再改名, 失敗即throw(estimKeys隨之reject)
                    writeStrategy(fpStrategy, res)

                    //覆寫之日誌, 寫入成功後才印(新檔無日誌)
                    if (useShowLog && size(logs) > 0) {
                        console.log(...logs)
                    }

                    //lbEq, 本次寫入之值即此檔之現值(身分與口徑同本次; summary即寫出之內容, 同其後讀檔所得者); 不可解讀(讀回時將拒寫)者刪除, 其後照常讀檔
                    let okNew = true
                    try {
                        chkRatioOld(summary.rEquivalentCumuProfitOrLossFinalNormYear)
                    }
                    catch (err) {
                        okNew = false
                    }
                    if (okNew) {
                        lbEq.set(fpStrategy, rCmp)
                    }
                    else {
                        lbEq.delete(fpStrategy)
                    }

                }

            }

        }

        //memoFit, 記錄本組之結果(評估完成才記; 拋錯者不記)
        if (kXs !== null) {
            memoFit.set(kXs, {
                fitness: fitnessCore,
                pass,
                fp: fpCore,
                rNew: rCore,
                brief: pass ? resBrief : null,
            })
        }

        return fitnessCore
    }

    //oml
    let oml = omlPSO
    if (methodOml === 'RGA') {
        oml = omlRGA
    }
    else if (methodOml === 'DE') {
        oml = omlDE
    }
    else if (methodOml === 'HS') {
        oml = omlHS
    }
    else if (methodOml === 'PSO') {
        oml = omlPSO
    }
    else if (methodOml === 'ACO') {
        oml = omlACO
    }

    //m
    let m = await oml(dps, fun, {
        // funGenerationBefore,
        // funGenerationAfter,
        // funGetBetter,
        ...optReader.rest(),
    })
    if (useShowLog) {
        // console.log('m', m)
        console.log('bestSolution', m.bestSolution)
        console.log('stopMode', m.stopMode)
        console.log('stopIteration', m.stopIteration)
        console.log('stopExecutions', m.stopExecutions)
    }

    return m
}


export default estimKeys
