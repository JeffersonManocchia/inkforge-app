/**
 * 章节编号：统一「第 N 章」的编号风格，可在应用设置里选择中文数字或阿拉伯数字。
 * 只负责生成新章节的默认标题，不会自动改写用户已命名/已修改的章节。
 */
import type { ChapterNumberStyle } from '../types.js';
/** 正整数 → 中文数字：1→一，10→十，11→十一，20→二十，101→一百零一，10000→一万。 */
export declare function intToChinese(n: number): string;
/** 新章节的默认标题：中文「第一章」或阿拉伯「第1章」。 */
export declare function formatChapterTitle(index: number, style?: ChapterNumberStyle): string;
//# sourceMappingURL=chapterNumber.d.ts.map