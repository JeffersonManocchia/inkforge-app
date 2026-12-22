/**
 * AI 写作能力的提示词与输出清洗（纯函数）：
 * - 节点完成度核对（配合 outline/nodeEval 的分批与证据校验）
 * - 全章润色 / 选区局部润色
 * - 取名器 AI 取名（遵循本地分类与子分类规则）
 */
import type { ChatMessage } from './chat.js';
import type { StoryNode } from '../types.js';
import type { NodeEvalBatch } from '../outline/nodeEval.js';
import type { GeneratedName } from '../names/generator.js';
export declare function buildNodeEvalMessages(node: Pick<StoryNode, 'title' | 'summary' | 'keyPoints'>, batch: NodeEvalBatch, batchCount?: number): ChatMessage[];
export interface PolishPromptOptions {
    mode: 'chapter' | 'selection';
    /** 仅局部润色时提供：选中文字前后的正文，用于保持衔接（不会输出） */
    context?: string;
}
export declare function buildPolishMessages(original: string, opts: PolishPromptOptions): ChatMessage[];
/** 清洗润色输出：去掉整段代码块围栏与「润色后：」之类的前缀，统一换行。 */
export declare function cleanPolishOutput(raw: string): string;
export interface AiNamingParams {
    category: string;
    subCategory?: string;
    count: number;
    /** 本地已生成 / 已展示的名字，AI 结果需避开 */
    existing?: string[];
    /** 本地同一批名字示例，给 AI 对齐风格（可选） */
    examples?: string[];
}
export declare function buildAiNamingMessages(p: AiNamingParams): ChatMessage[];
export interface ParseAiNamesParams {
    category: string;
    subCategory?: string;
    existing?: string[];
    count?: number;
}
/** 解析 AI 取名 JSON，转成与本地取名器一致的 GeneratedName（含逐段释义与整体寓意）。 */
export declare function parseAiNames(raw: string, params: ParseAiNamesParams): GeneratedName[];
//# sourceMappingURL=writing.d.ts.map