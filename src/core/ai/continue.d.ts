/**
 * AI 续写（卡文辅助）：提示词构造、上下文截取与输出清洗（纯函数）。
 *
 * 安全边界：续写结果永远只是「提案」，不在正文编辑器内联修改；
 * 由独立确认窗口展示，作者确认后才追加到章节末尾，未确认关闭则保存为章节副本。
 */
import type { ChatMessage } from './chat.js';
/** 续写最多参考的原文末尾字符数（控制 token，避免超长章节整章发送）。 */
export declare const CONTINUE_CONTEXT_MAX = 3600;
export declare const CONTINUE_TARGET_MIN = 150;
export declare const CONTINUE_TARGET_MAX = 2000;
/** 续写篇幅默认值（约数）。 */
export declare const CONTINUE_TARGET_DEFAULT = 600;
/** 确认窗口可选篇幅档位。 */
export declare const CONTINUE_TARGET_OPTIONS: readonly [300, 600, 1000];
export interface ContinuePromptOptions {
    bookTitle?: string;
    volumeTitle?: string;
    chapterTitle?: string;
    /** 本章关联小说节点的细纲 / 重要内容摘要（仅作方向参考） */
    nodeHint?: string;
    /** 人物卡名单（仅作称呼参考） */
    characterHint?: string;
    /** 期望续写字数（约数） */
    targetChars?: number;
    /** 参考上下文上限，默认 CONTINUE_CONTEXT_MAX */
    maxContextChars?: number;
}
/** 把期望字数规范到允许范围（非数字时回落默认值）。 */
export declare function clampContinueTarget(n?: number): number;
/** 截取原文末尾用于续写的上下文（统一换行、去掉末尾空白；超长时只保留末尾）。 */
export declare function pickContinueContext(original: string, maxChars?: number): string;
/**
 * 构造续写对话消息：
 * - system 约束：只输出新增正文、不重复/改写原文、延续人称视角文风、无标题/解释/Markdown；
 * - user 提供作品信息、可选细纲与人物名单、原文（超长仅取末尾）与目标篇幅。
 */
export declare function buildContinueMessages(original: string, opts?: ContinuePromptOptions): ChatMessage[];
/**
 * 清洗续写输出：去整段代码围栏、去「续写：」等常见前缀、统一换行，
 * 并在模型重复输出原文末尾时剥离该重复片段（只看末尾短后缀，避免误删正常续写）。
 */
export declare function cleanContinueOutput(raw: string, original?: string): string;
//# sourceMappingURL=continue.d.ts.map