import type { Book, Chapter, FormatPreset, StoryNode } from '../types.js';
/** 单章导出。 */
export declare function buildChapterDocx(chapter: Chapter, preset?: FormatPreset): Promise<Uint8Array>;
/** 整书导出：封面页 + 目录占位 + 按卷章顺序展开。 */
export declare function buildBookDocx(book: Book, preset?: FormatPreset): Promise<Uint8Array>;
/** 小说节点细纲导出的选项。 */
export interface StoryOutlineExportOptions {
    /** 固定导出时间戳（测试用；默认当前时间） */
    generatedAt?: number;
}
/**
 * 导出小说节点细纲为 Word：按卷分组（含未分卷），每个节点含状态/完成度、预计完成日期、
 * 关联章节、重要内容清单、细纲与关联设定。
 */
export declare function buildStoryNodesDocx(book: Book, nodes: StoryNode[], options?: StoryOutlineExportOptions): Promise<Uint8Array>;
//# sourceMappingURL=exporter.d.ts.map