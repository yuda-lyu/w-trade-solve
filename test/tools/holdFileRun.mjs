//子行程: 開啟指定檔案並持有, 印出held後等父行程送出資料或關閉stdin才釋放結束(另設20秒上限避免懸置); 非測試檔
//  用法: node holdFileRun.mjs <檔> <shared|exclusive>
import fs from 'fs'


let [fp, mode] = process.argv.slice(2)
let flags = fs.constants.O_RDONLY
if (mode === 'exclusive') {
    flags |= 0x10000000 //libuv之UV_FS_O_EXLOCK(僅Windows有效): 不分享讀寫刪, 他行程讀取得EBUSY
}
let h = fs.openSync(fp, flags)
setTimeout(() => process.exit(2), 20000)
let release = () => {
    fs.closeSync(h)
    process.exit(0)
}
process.stdin.once('data', release)
process.stdin.once('end', release)
process.stdout.write('held\n')
