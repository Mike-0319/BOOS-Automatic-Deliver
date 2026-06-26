/**
 * 打包脚本 - 将 dist 目录压缩为 zip
 * 用于发布到 Chrome Web Store
 */

import { createWriteStream } from 'fs'
import { resolve, basename } from 'path'
import { fileURLToPath } from 'url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

async function zip() {
  const archiver = (await import('archiver')).default
  const distPath = resolve(__dirname, '../dist')
  const outputPath = resolve(__dirname, '../boss-auto-apply.zip')

  const output = createWriteStream(outputPath)
  const archive = archiver('zip', { zlib: { level: 9 } })

  output.on('close', () => {
    console.log(`打包完成: ${outputPath} (${archive.pointer()} bytes)`)
  })

  archive.on('error', (err) => {
    throw err
  })

  archive.pipe(output)
  archive.directory(distPath, false)
  await archive.finalize()
}

zip().catch(console.error)
