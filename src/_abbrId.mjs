import replaceObj from 'wsemi/src/replaceObj.mjs'


//kpAbbr, 識別字串之固定縮寫(依序)
let kpAbbr = {
    'price_': 'p_',
    'index_': 'i_',
    'Ohlc_': 'o_',
    'Close_': 'c_',
    'Volumn_': 'v_',
}


//abbrId, 識別字串(tid、sid)之縮寫替換(genTid與genSid共用, 內部用, 不入文件): 依序剔除`${coin}_`、剔除`${interval}_`、再依kpAbbr替換, 皆為字面取代
//  coin與interval之樣式可能與固定縮寫之鍵相同(如coin為'price'), 故不併入同一物件而逐項先行剔除
let abbrId = (id, coin, interval) => {
    id = id.replaceAll(`${coin}_`, '')
    id = id.replaceAll(`${interval}_`, '')
    return replaceObj(id, kpAbbr)
}


export default abbrId
