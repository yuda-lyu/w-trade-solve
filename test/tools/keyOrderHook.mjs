//模組解析鉤子(測試用, 經module.register載入): 本套件之src/estimPicks.mjs取用w-data-tdprovide時改解析為keyOrderStub.mjs(指標key清單經重排之替身); 他處之取用不受影響
let urlStub = new URL('./keyOrderStub.mjs', import.meta.url).href

export async function resolve(specifier, context, nextResolve) {
    if (specifier === 'w-data-tdprovide' && /\/src\/estimPicks\.mjs$/.test(String(context.parentURL || ''))) {
        return { url: urlStub, shortCircuit: true }
    }
    return nextResolve(specifier, context)
}
