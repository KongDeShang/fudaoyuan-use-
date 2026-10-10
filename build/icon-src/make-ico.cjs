const sharp = require('sharp')
const fs = require('fs')

/** 手动组装 Windows ICO：ICONDIR + 每尺寸一条 ICONDIRENTRY + 各自 PNG 数据 */
async function buildIco(src, sizes) {
  const pngs = []
  for (const s of sizes) {
    pngs.push(await sharp(src).resize(s, s).png({ compressionLevel: 9 }).toBuffer())
  }
  const n = pngs.length
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type = icon
  header.writeUInt16LE(n, 4) // count
  const entries = []
  let offset = 6 + n * 16
  for (let i = 0; i < n; i++) {
    const s = sizes[i]
    const e = Buffer.alloc(16)
    e[0] = s >= 256 ? 0 : s       // width (0 = 256)
    e[1] = s >= 256 ? 0 : s       // height
    e[2] = 0 // palette
    e[3] = 0 // reserved
    e.writeUInt16LE(1, 4)  // planes
    e.writeUInt16LE(32, 6) // bitcount
    e.writeUInt32LE(pngs[i].length, 8)  // bytesInRes
    e.writeUInt32LE(offset, 12)         // imageOffset
    entries.push(e)
    offset += pngs[i].length
  }
  const ico = Buffer.concat([header, ...entries, ...pngs])
  fs.writeFileSync('build/icon.ico', ico)
  console.log('build/icon.ico written:', ico.length, 'bytes, sizes =', sizes.join('/'))
}

async function main() {
  const src = 'build/icon-src/iconA-final.jpg'
  await buildIco(src, [16, 24, 32, 48, 64, 128, 256])
  const big = await sharp(src).resize(512, 512).png().toBuffer()
  fs.writeFileSync('build/icon.png', big)
  console.log('build/icon.png written:', big.length, 'bytes')
}
main().catch((e) => { console.error('ERR', e); process.exit(1) })
