/**
 * 构建脚本：将 content scripts 打包为单文件（内联所有依赖）
 * 解决 Chrome extension content script 不能使用 import 语句的问题
 */
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'
import { readFileSync, writeFileSync, existsSync } from 'fs'

const root = resolve(import.meta.dirname, '..')

async function main() {
  console.log('🏗️  开始构建...')

  // 1. 构建 popup + background（允许代码分割）
  await build({
    root,
    configFile: false,
    plugins: [vue()],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      base: './',
      rollupOptions: {
        input: {
          popup: resolve(root, 'popup.html'),
          background: resolve(root, 'src/background/index.js'),
        },
        output: {
          entryFileNames: '[name].js',
          chunkFileNames: 'chunks/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        }
      },
      minify: false,
      sourcemap: false,
      cssCodeSplit: false,
    },
    resolve: { alias: { '@': resolve(root, 'src') } },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  })
  console.log('✅ popup + background 构建完成')

  // 2. 构建 content-search（单文件，内联所有依赖）
  await build({
    root,
    configFile: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      lib: {
        entry: resolve(root, 'src/content/search/index.js'),
        formats: ['es'],
        fileName: () => 'content-search',
      },
      rollupOptions: {
        output: {
          entryFileNames: 'content-search.js',
        }
      },
      minify: false,
      sourcemap: false,
    },
    resolve: { alias: { '@': resolve(root, 'src') } },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  })
  console.log('✅ content-search 构建完成')

  // 3. 构建 content-chat（单文件，内联所有依赖）
  await build({
    root,
    configFile: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      lib: {
        entry: resolve(root, 'src/content/chat/index.js'),
        formats: ['es'],
        fileName: () => 'content-chat',
      },
      rollupOptions: {
        output: {
          entryFileNames: 'content-chat.js',
        }
      },
      minify: false,
      sourcemap: false,
    },
    resolve: { alias: { '@': resolve(root, 'src') } },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  })
  console.log('✅ content-chat 构建完成')

  // 4. 复制 manifest.json 和 CSS 文件
  const manifest = readFileSync(resolve(root, 'manifest.json'), 'utf-8')
  writeFileSync(resolve(root, 'dist/manifest.json'), manifest)
  // 复制 CSS 文件到 dist
  const cssSrc = resolve(root, 'src/styles/content.css')
  if (existsSync(cssSrc)) {
    const cssContent = readFileSync(cssSrc, 'utf-8')
    writeFileSync(resolve(root, 'dist/content.css'), cssContent)
  }
  console.log('✅ manifest.json + CSS 复制完成')

  // 5. 验证构建结果
  const distDir = resolve(root, 'dist')
  const files = ['manifest.json', 'popup.html', 'popup.js', 'background.js', 'content-search.js', 'content-chat.js']
  for (const f of files) {
    const exists = existsSync(resolve(distDir, f))
    if (exists) {
      const size = readFileSync(resolve(distDir, f)).length
      console.log(`  📄 ${f} (${(size / 1024).toFixed(1)}KB)`)
    } else {
      console.error(`  ❌ 缺少: ${f}`)
    }
  }

  // 6. 验证 content scripts 不包含 import 语句（内联成功）
  for (const f of ['content-search.js', 'content-chat.js']) {
    const content = readFileSync(resolve(distDir, f), 'utf-8')
    // 检查是否有指向 chunks 的 import
    const hasChunkImport = content.includes('from "./chunks/')
    if (hasChunkImport) {
      console.error(`  ⚠️ ${f} 仍包含 chunk 引用，可能在 Chrome 中加载失败`)
    } else {
      console.log(`  ✅ ${f} 已内联所有依赖`)
    }
  }

  console.log('\n🎉 构建完成！请加载 dist 目录到 Chrome')
}

main().catch(console.error)
