/** 分块文档模型：正文按段落切块，统计与导出只走块，避免整章字符串反复扫描。 */
export interface TextBlock {
    id: string;
    text: string;
    kind: 'paragraph' | 'heading' | 'quote' | 'divider';
}
/** 中文码字语境下的字数：汉字、字母、数字各计 1，标点/空白不计。 */
export declare function countChineseWords(text: string): number;
export declare function splitIntoBlocks(content: string): TextBlock[];
export declare function joinBlocks(blocks: TextBlock[]): string;
/** FNV-1a 32bit，轻量内容哈希，足够做同步冲突检测。 */
export declare function contentHash(text: string): string;
/** 段落聚焦：返回光标所在段落的起止偏移。 */
export declare function paragraphRange(text: string, cursor: number): {
    start: number;
    end: number;
};
/** 一键排版：首行缩进 N 字、段间空行可选、去行尾空白。 */
export interface IndentOptions {
    indentChars: number;
    blankBetweenParagraphs: boolean;
    trimTrailingSpace: boolean;
}
export declare function applyLayout(content: string, opt: IndentOptions): string;
/** 自动分章：按字数把超长正文切成多章。 */
export declare function autoSplitChapter(content: string, maxChars: number): string[];
//# sourceMappingURL=blocks.d.ts.map