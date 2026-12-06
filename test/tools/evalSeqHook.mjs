//模組解析鉤子(測試用, 經module.register載入): 本套件取用w-optimization/src/omlPSO.mjs時改解析為「依序評估指定之設計變數組」之替身最佳化函數
//  替身自globalThis.__evalSeq取設計變數組之清單(由子行程test/tools/evalSeqRun.mjs於每次呼叫estimKeys前設定), 依序以await呼叫適應函數, 各次之回傳值依序記於globalThis.__evalOut, 收到之opt(第3參數)記於globalThis.__evalOpt
//  w-optimization與回測套件內部之相對取用不受影響
let stubSeq = () => {
    let code = [
        'export const isStub = true',
        'export default async function (dps, fun, opt) {',
        '    globalThis.__evalOpt = opt',
        '    let seq = globalThis.__evalSeq || []',
        '    let outs = []',
        '    globalThis.__evalOut = outs',
        '    for (let xs of seq) {',
        '        outs.push(await fun(xs))',
        '    }',
        '    return { bestSolution: null, stopMode: \'stub\', stopIteration: 0, stopExecutions: seq.length }',
        '}',
    ].join('\n')
    return `data:text/javascript,${encodeURIComponent(code)}`
}

export async function resolve(specifier, context, nextResolve) {
    let parent = String(context.parentURL || '').replace(/\\/g, '/')
    if (specifier === 'w-optimization/src/omlPSO.mjs' && !/\/node_modules\/w-optimization\//.test(parent)) {
        return { url: stubSeq(), shortCircuit: true }
    }
    return nextResolve(specifier, context)
}
