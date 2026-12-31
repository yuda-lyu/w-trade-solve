//替身序列提供者(測試用, 由keyOrderHook換入): 同w-data-tdprovide, 惟getKeysParam之回傳經globalThis.__keyOrder重排(刻意不排序之清單), 並記於globalThis.__keysGiven
import dataProvide from 'w-data-tdprovide'

export let isStub = true

export default (...args) => {
    let pv = dataProvide(...args)
    return {
        ...pv,
        getKeysParam: (...a) => {
            let ks = globalThis.__keyOrder([...pv.getKeysParam(...a)])
            globalThis.__keysGiven = [...ks]
            return ks
        },
    }
}
