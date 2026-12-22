/**
 * 富文本工具：桌面端编辑器保存的 HTML 片段 ⇄ 纯文本、Word 文本运行。
 * 只支持行内格式：粗体、斜体、下划线、字体颜色、字体族（不用正则解析任意嵌套 HTML，
 * 而是用轻量 tokenizer + 栈，足以覆盖 contenteditable 产生的结构）。
 */
export interface RichRun {
    text: string;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    color?: string;
    font?: string;
}
export interface RichLine {
    runs: RichRun[];
}
/** 将 rgb()/颜色名统一为 #rrggbb（无法识别时返回 undefined）。 */
export declare function normalizeColor(input: string | undefined): string | undefined;
export declare function decodeEntities(text: string): string;
export declare function escapeHtml(text: string): string;
/** 纯文本 → 编辑器初始 HTML：转义并用 <br> 保留换行。 */
export declare function plainToHtml(text: string): string;
/**
 * HTML → 按行分组的文本运行数组。
 * 识别 <br>/<div>/<p>/<li> 作为换行；<b>/<strong>/<i>/<em>/<u> 与带 style 的 span/font 提供行内格式。
 */
export declare function parseRichLines(html: string): RichLine[];
/** HTML → 纯文本（按行 \n 连接），用于与正文 content 对比或统计。 */
export declare function htmlToPlain(html: string): string;
/** 是否含行内富文本格式（粗体/斜体/下划线/颜色/字体）；仅 <div>/<br> 换行的 HTML 不算。 */
export declare function hasInlineFormat(html: string): boolean;
export interface RichLayoutOptions {
    indentChars: number;
    blankBetweenParagraphs: boolean;
    trimTrailingSpace: boolean;
}
/**
 * 保留行内富文本格式的一键排版：按行重排首行缩进与段间空行，加粗/斜体/下划线/颜色/字体随文字保留。
 * 返回的 content（纯文本）与 contentHtml（<br> 分行）互相对应。
 */
export declare function applyLayoutRich(html: string, opt: RichLayoutOptions): {
    content: string;
    contentHtml: string;
};
//# sourceMappingURL=rich.d.ts.map