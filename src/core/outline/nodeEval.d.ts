/**
 * 小说节点「AI 完成度核对」的分批与结果解析（纯函数，网络调用在桌面端主进程）。
 *
 * 设计目标（多章节关联）：
 * - 一个节点可以关联多章；按「每批最多 6 章 / 约 6500 字」自动分批，避免一次送太长导致
 *   Token 过长、模型注意力分散或输出被截断；单章过长时按段落切片。
 * - 每批都让 AI 对该节点的全部重要内容逐项判断。
 * - 全部批次结果按「重要内容」做 OR 合并：任意一批有合法证据判定命中即视为命中；
 *   完成度仍由「重要内容清单」勾选数派生（命中项需用户采纳后才勾选，可手动取消）。
 * - 证据必须是该批正文中的原文摘录（忽略空白差异）；证据缺失/对不上时该命中作废并标记原因。
 */
import type { StoryNode, StoryNodeKeyPoint } from '../types.js';
export declare const NODE_EVAL_MAX_CHARS = 6500;
export declare const NODE_EVAL_MAX_CHAPTERS = 6;
export declare const NODE_EVAL_MAX_LISTED_CHAPTERS = 60;
export interface NodeEvalChapterInput {
    id: string;
    title: string;
    content: string;
    volumeTitle?: string;
}
export interface NodeEvalBatchChapter {
    chapterId: string;
    chapterTitle: string;
    volumeTitle?: string;
    /** 本章被切成多片时的序号（从 1 开始）与总片数 */
    part: number;
    parts: number;
    content: string;
}
export interface NodeEvalBatch {
    /** 从 1 开始 */
    index: number;
    chapters: NodeEvalBatchChapter[];
    /** 送入模型的文本（含段落/章节标题头） */
    text: string;
    /** 仅正文拼接（用于校验证据是否原文子串） */
    sourceText: string;
    chars: number;
}
export interface BuildNodeEvalOptions {
    maxCharsPerBatch?: number;
    maxChaptersPerBatch?: number;
}
/** 将单章正文按段落切成不超过 maxChars 的片段；超长段落硬切。 */
export declare function splitChapterContent(content: string, maxChars: number): string[];
/** 把多章正文按字数与章数上限打包成若干批。空章节会被跳过；无内容时返回 []。 */
export declare function buildNodeEvalBatches(chapters: NodeEvalChapterInput[], opts?: BuildNodeEvalOptions): NodeEvalBatch[];
export interface RawKeyPointEval {
    keyPointId: string;
    matched: boolean;
    confidence: number;
    evidence: string;
    reason: string;
    /** AI 声称命中但证据为空/不是正文原文摘录，已按未命中处理 */
    invalidEvidence?: boolean;
}
/** 从模型返回文本中提取 JSON（容忍 ```json 代码块与前后说明文字）。 */
export declare function extractJsonFromAiText(raw: string): unknown;
/**
 * 解析单批 AI 核对结果，并对齐到节点的重要内容清单。
 * - 容忍字段别名：keyPointId / id / key_point_id / index（1 基序号）
 * - matched=true 但证据为空或不是正文原文（忽略空白差异）时，强制 matched=false 并标记 invalidEvidence
 * - 模型漏掉的项补为未命中
 */
export declare function parseNodeEvalResponse(raw: string, keyPoints: Array<Pick<StoryNodeKeyPoint, 'id' | 'text'>>, sourceText: string): RawKeyPointEval[];
export interface NodeEvalBatchOutcome {
    batchIndex: number;
    results: RawKeyPointEval[];
}
export interface KeyPointEvalResult {
    keyPointId: string;
    text: string;
    matched: boolean;
    confidence: number;
    evidence: string;
    reason: string;
    /** 判定命中的批次序号（从 1 开始） */
    batchIndexes: number[];
    /** 该节点共参与核对的批次数 */
    evaluatedBatches: number;
    /** 至少有一批 AI 声称命中但证据无效（且最终没有有效命中） */
    invalidEvidence?: boolean;
}
/** 合并多批核对结果：按重要内容 OR 合并（合法证据的命中任一即命中），取置信度最高的一条证据。 */
export declare function mergeNodeEvalResults(keyPoints: Array<Pick<StoryNodeKeyPoint, 'id' | 'text'>>, outcomes: NodeEvalBatchOutcome[]): KeyPointEvalResult[];
/** 便捷封装：把多章打包分批调用结果合并成节点结论（不做网络请求）。 */
export declare function nodeEvalProgress(result: Pick<KeyPointEvalResult, 'matched'>[]): {
    done: number;
    total: number;
    pct: number;
};
/** 供提示词与界面使用：节点摘要信息。 */
export declare function nodeEvalSubject(node: Pick<StoryNode, 'title' | 'summary' | 'keyPoints'>): {
    title: string;
    summary: string;
    keyPoints: {
        id: string;
        index: number;
        text: string;
    }[];
};
//# sourceMappingURL=nodeEval.d.ts.map