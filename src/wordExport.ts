/**
 * Word 导出：复用共享核心的 docx 生成逻辑（单章 / 整书 / 小说节点细纲），
 * Web 端直接触发浏览器下载；原生端写入缓存文件后调起系统分享面板（可另存为 / 发送给其它应用）。
 */
import { Platform } from 'react-native'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import {
  DEFAULT_PRESET,
  buildBookDocx,
  buildChapterDocx,
  buildStoryNodesDocx,
  type Book,
  type Chapter,
  type FormatPreset,
  type StoryNode,
} from './core'

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export interface ExportResult {
  ok: boolean
  message: string
  fileName?: string
  bytes?: number
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

/** 文件名清洗：去掉系统不允许的字符并截断长度。 */
export function safeFileName(raw: string, fallback = '未命名'): string {
  const cleaned = (raw || '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  return cleaned || fallback
}

function downloadOnWeb(bytes: Uint8Array, fileName: string): ExportResult {
  try {
    const blob = new Blob([bytes as unknown as BlobPart], { type: DOCX_MIME })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    setTimeout(() => {
      try {
        document.body.removeChild(a)
      } catch {
        /* 忽略 */
      }
      URL.revokeObjectURL(url)
    }, 1500)
    return {
      ok: true,
      message: `已开始下载：${fileName}（${formatBytes(bytes.length)}）`,
      fileName,
      bytes: bytes.length,
    }
  } catch (e) {
    return { ok: false, message: `下载失败：${e instanceof Error ? e.message : String(e)}` }
  }
}

/** 保存 .docx 字节：Web 下载；原生写入缓存并调起系统分享。 */
export async function saveDocxBytes(bytes: Uint8Array, baseName: string): Promise<ExportResult> {
  const fileName = `${safeFileName(baseName)}.docx`
  if (Platform.OS === 'web') return downloadOnWeb(bytes, fileName)
  try {
    const file = new File(Paths.cache, fileName)
    if (file.exists) file.delete()
    await file.write(bytes)
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, {
        mimeType: DOCX_MIME,
        dialogTitle: '导出 Word',
        UTI: 'org.openxmlformats.wordprocessingml.document',
      })
      return {
        ok: true,
        message: `已生成并调起分享：${fileName}（${formatBytes(bytes.length)}）`,
        fileName,
        bytes: bytes.length,
      }
    }
    return {
      ok: true,
      message: `已保存到缓存目录：${fileName}（${formatBytes(bytes.length)}）`,
      fileName,
      bytes: bytes.length,
    }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}

/** 导出单章 Word。 */
export async function exportChapterWord(
  chapter: Chapter,
  preset: FormatPreset = DEFAULT_PRESET
): Promise<ExportResult> {
  try {
    const bytes = await buildChapterDocx(chapter, preset)
    return await saveDocxBytes(bytes, chapter.title || '未命名章节')
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}

/** 导出整书 Word（封面 + 按卷章顺序）。 */
export async function exportBookWord(book: Book, preset: FormatPreset = DEFAULT_PRESET): Promise<ExportResult> {
  try {
    const bytes = await buildBookDocx(book, preset)
    return await saveDocxBytes(bytes, book.title || '未命名作品')
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}

/** 导出当前书的小说节点细纲 Word（按卷分组，含重要内容、细纲与关联设定）。 */
export async function exportStoryNodesWord(book: Book, nodes: StoryNode[]): Promise<ExportResult> {
  const mine = nodes.filter((n) => n.bookId === book.id)
  if (!mine.length) return { ok: false, message: '当前书还没有小说节点，无法导出细纲' }
  try {
    const bytes = await buildStoryNodesDocx(book, mine)
    return await saveDocxBytes(bytes, `${book.title || '未命名作品'}-细纲`)
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}
