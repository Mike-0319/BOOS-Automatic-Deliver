import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'
import { readFileSync, writeFileSync } from 'fs'

const root = resolve(import.meta.dirname)

export default defineConfig(({ mode }) => {
  const isDev = mode === 'development'

  return {
    plugins: [
      vue(),
      {
        name: 'copy-manifest',
        writeBundle() {
          const manifest = readFileSync(resolve(root, 'manifest.json'), 'utf-8')
          writeFileSync(resolve(root, 'dist/manifest.json'), manifest)
        }
      }
    ],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      base: './',
      rollupOptions: {
        input: {
          popup: resolve(root, 'popup.html'),
          background: resolve(root, 'src/background/index.js'),
          'content-search': resolve(root, 'src/content/search/index.js'),
          'content-chat': resolve(root, 'src/content/chat/index.js'),
        },
        output: {
          entryFileNames: '[name].js',
          chunkFileNames: 'chunks/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        }
      },
      minify: false,
      sourcemap: isDev ? 'inline' : false,
      cssCodeSplit: false
    },
    resolve: {
      alias: {
        '@': resolve(root, 'src')
      }
    },
    define: {
      __DEV__: JSON.stringify(isDev),
      'process.env.NODE_ENV': JSON.stringify(mode)
    }
  }
})
