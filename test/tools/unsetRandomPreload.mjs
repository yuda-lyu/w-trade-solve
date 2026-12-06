//預載(--import): 先於任何套件載入, 把Math.random換成固定序列(lodash於載入時即捕捉Math.random, 載入後才換會漏掉其使用者)
//  序列: 環境變數UNSET_RANDOM_SEQ(JSON數字陣列)為前綴, 其後接mulberry32(5)
//  globalThis.__unsetRandom: reset()自頭重放序列、draws為已取值次數
let seq = JSON.parse(process.env.UNSET_RANDOM_SEQ || '[]')

let mulberry32 = (seed) => {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

let pos = 0
let tail = mulberry32(5)

globalThis.__unsetRandom = {
    reset() {
        pos = 0
        tail = mulberry32(5)
    },
    get draws() {
        return pos
    },
}

Math.random = () => {
    let v = pos < seq.length ? seq[pos] : tail()
    pos++
    return v
}
