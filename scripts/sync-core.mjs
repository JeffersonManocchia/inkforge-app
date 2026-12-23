/**
 * 把桌面端共享核心 @inkforge/core 的编译产物（JS + 类型声明）同步到移动端 src/core。
 * 用法：先在工作区根目录执行 `npm run build -w @inkforge/core`，再执行 `npm run sync:core`。
 * 说明：移动端与桌面端共享同一套逻辑，含 Word 导出（format/exporter，基于 docx）；
 * 移动端用 Packer.toArrayBuffer 生成字节后自行落盘 / 分享（见 src/wordExport.ts）。
 */
import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dest = resolve(here, '../src/core')
const source = resolve(here, '../../inkforge/packages/core/dist')

if (!existsSync(source)) {
  console.error(`未找到核心产物：${source}\n请先在 inkforge 根目录执行 npm run build -w @inkforge/core`)
  process.exit(1)
}

const modules = [
  'types',
  'document/blocks',
  'format/presets',
  'format/exporter',
  'rich',
  'names/data',
  'names/catalog',
  'names/pools',
  'names/generator',
  'outline/tree',
  'outline/chapterNumber',
  'outline/storyNodes',
  'outline/nodeEval',
  'ai/chat',
  'ai/models',
  'ai/providers',
  'ai/writing',
  'ai/continue',
  'ai/inspiration',
  'characters/importance',
  'characters/graph',
  'stats/counter',
  'stats/forecast',
  'sensitive',
  'pinyin',
  'proofread',
  'sync/adapter',
  'sync/engine',
]

rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })

for (const mod of modules) {
  for (const ext of ['.js', '.d.ts']) {
    const from = join(source, mod + ext)
    if (!existsSync(from)) continue
    const to = join(dest, mod + ext)
    mkdirSync(dirname(to), { recursive: true })
    cpSync(from, to)
  }
}

const exportsList = modules.map((m) => `export * from './${m}.js'`).join('\n') + '\n'
writeFileSync(join(dest, 'index.js'), exportsList)
writeFileSync(join(dest, 'index.d.ts'), exportsList)
console.log(`已同步 ${modules.length} 个核心模块到 src/core`)
