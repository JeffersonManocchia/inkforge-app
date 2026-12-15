import type { FormatPreset } from '../types.js';
/**
 * 内置排版预设。
 * 数值约定：fontSize 为 Word 半磅（24 = 12pt ≈ 小四），lineSpacing 为倍数，
 * bodyIndentChars 为首行缩进字符数（2 即中文小说传统缩进两格）。
 */
export declare const DEFAULT_PRESET: FormatPreset;
/** 番茄小说：移动端阅读为主，行距更舒展，段间留白。 */
export declare const FANQIE_PRESET: FormatPreset;
/** 纵横中文网：传统网文排版，首行缩进两字、段间不空行、两端对齐。 */
export declare const ZONGHENG_PRESET: FormatPreset;
export declare const BUILTIN_PRESETS: FormatPreset[];
//# sourceMappingURL=presets.d.ts.map