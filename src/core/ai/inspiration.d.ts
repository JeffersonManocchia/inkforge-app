/**
 * 灵感随笔 AI 归纳 / 串联（MVP 纯函数）：
 * - 只读汇总当前书的灵感随笔、大纲、人物与关系、小说节点与章节标题（不读取正文全文）
 * - 素材估算超过约 4,000 tokens 时按模块 / 卷分块提取要点（map），再汇总合并（reduce）
 * - 每条要点必须附带素材来源 ID；解析时对照来源注册表校验，未知 ID 丢弃并计数
 * - 最终只产出一份带来源引用的新副本内容，不修改原始灵感、人物、大纲或节点
 */
import type { ChatMessage } from './chat.js';
export type InspirationDigestScope = 'selected' | 'inspirations' | 'book';
export declare const INSPIRATION_SCOPE_LABELS: Record<InspirationDigestScope, string>;
/** 新副本固定标签：用于在灵感列表中识别 AI 生成内容。 */
export declare const AI_INSPIRATION_TAG = "AI \u751F\u6210";
export declare const AI_INSPIRATION_DIGEST_TAG = "AI \u5F52\u7EB3";
/** 中文约 0.8 token / 字（与费用评估口径一致）。 */
export declare const DIGEST_CHARS_PER_TOKEN = 0.8;
/** 素材不超过该估算 token 数时单次调用完成归纳；超过则分块 map → reduce。 */
export declare const DIGEST_DIRECT_TOKEN_LIMIT = 4000;
/** 分块后单块素材的估算 token 上限。 */
export declare const DIGEST_CHUNK_TOKEN_LIMIT = 3200;
/** 分块上限，避免异常大的书触发过多调用。 */
export declare const DIGEST_MAX_CHUNKS = 14;
/** 单次最终输出的 max_tokens（overview + insights + gaps）。 */
export declare const DIGEST_FINAL_MAX_TOKENS = 2048;
/** 分块提取单块的 max_tokens。 */
export declare const DIGEST_MAP_MAX_TOKENS = 1024;
export type InspirationSourceKind = 'inspiration' | 'outline' | 'character' | 'relation' | 'storyNode' | 'chapter';
export interface InspirationSource {
    /** 提供给模型的稳定引用键（如 insp:abc、char:xyz），解析时原样校验。 */
    key: string;
    kind: InspirationSourceKind;
    id: string;
    /** 展示用标签（如「人物·萧炎」「节点·退婚与觉醒」）。 */
    label: string;
}
export interface DigestInspirationInput {
    id: string;
    title: string;
    content: string;
    tags?: string[];
}
export interface DigestOutlineInput {
    id: string;
    parentId?: string | null;
    title: string;
    content?: string;
    order?: number;
}
export interface DigestCharacterInput {
    id: string;
    name: string;
    gender?: string;
    role?: string;
    importance?: string;
    faction?: string;
    appearance?: string;
    personality?: string;
    background?: string;
    description?: string;
    aliases?: string[];
}
export interface DigestRelationInput {
    id: string;
    from: string;
    to: string;
    kind: string;
    label?: string;
    note?: string;
}
export interface DigestStoryNodeInput {
    id: string;
    volumeId?: string;
    title: string;
    summary?: string;
    keyPoints?: Array<{
        text: string;
        done?: boolean;
    }>;
    links?: Array<{
        kind: string;
        name: string;
        note?: string;
        resolved?: boolean;
    }>;
    tags?: string[];
    order?: number;
}
export interface DigestVolumeInput {
    id: string;
    title: string;
    /** 仅取标题，不读取正文（避免 token 暴涨）。 */
    chapters?: Array<{
        id: string;
        title: string;
    }>;
}
export interface InspirationDigestInput {
    bookTitle: string;
    scope: InspirationDigestScope;
    /** 当前书的全部灵感随笔（selected 范围按 selectedIds 过滤）。 */
    inspirations: DigestInspirationInput[];
    selectedIds?: string[];
    outlines?: DigestOutlineInput[];
    characters?: DigestCharacterInput[];
    relations?: DigestRelationInput[];
    storyNodes?: DigestStoryNodeInput[];
    volumes?: DigestVolumeInput[];
}
export interface InspirationDigestChunk {
    /** 1 基块序号 */
    index: number;
    /** 块标题（包含的模块 / 卷名，供进度展示） */
    title: string;
    text: string;
    chars: number;
    estimatedTokens: number;
    /** 本块包含的素材来源键（用于校验模型返回的 sourceIds） */
    sourceKeys: string[];
}
export interface InspirationDigestCounts {
    inspirations: number;
    outlines: number;
    characters: number;
    relations: number;
    storyNodes: number;
    chapters: number;
    total: number;
}
export interface InspirationDigestPlan {
    scope: InspirationDigestScope;
    scopeLabel: string;
    bookTitle: string;
    /** direct：单次调用；chunked：分块 map → reduce */
    mode: 'direct' | 'chunked';
    /** 单次模式下的完整素材文本（chunked 模式下为空） */
    material: string;
    chunks: InspirationDigestChunk[];
    sources: InspirationSource[];
    counts: InspirationDigestCounts;
    estimatedTokens: number;
    /** 是否发生字段截断、条目超上限或分块超上限导致的省略 */
    truncated: boolean;
    /** 被省略的素材条目数（超上限 / 超分块数） */
    omitted: number;
}
export interface RawDigestPoint {
    text: string;
    sourceIds: string[];
}
export interface InspirationDigestInsight {
    title: string;
    summary: string;
    sources: InspirationSource[];
    tags: string[];
    /** 模型给出但无法匹配到已提供素材的来源 ID 数量（已忽略） */
    unresolvedSourceCount: number;
}
export interface ParsedInspirationDigest {
    overview: string;
    insights: InspirationDigestInsight[];
    gaps: string[];
    /** 全部要点中无法识别的来源 ID 总数 */
    unresolvedSourceCount: number;
}
export declare function estimateDigestTokens(chars: number): number;
/**
 * 构建归纳计划：收集素材、生成来源注册表，并按素材大小决定单次调用还是分块 map → reduce。
 * 所有字段做长度截断与条数上限，确保输入规模可控。
 */
export declare function buildInspirationDigestPlan(input: InspirationDigestInput): InspirationDigestPlan;
/** 单次模式（素材 ≤ 约 4,000 tokens）：一次性完成归纳、串联与完善。 */
export declare function buildInspirationDigestMessages(plan: Pick<InspirationDigestPlan, 'bookTitle' | 'scopeLabel' | 'material'>): ChatMessage[];
/** 分块模式（素材 > 约 4,000 tokens）：逐块提取要点，保留来源 ID。 */
export declare function buildInspirationMapMessages(plan: Pick<InspirationDigestPlan, 'bookTitle' | 'scopeLabel'>, chunk: Pick<InspirationDigestChunk, 'index' | 'text'>, chunkCount: number): ChatMessage[];
/** 分块模式第二步：把所有块的要点合并、去重、串联为最终 JSON。 */
export declare function buildInspirationReduceMessages(plan: Pick<InspirationDigestPlan, 'bookTitle' | 'scopeLabel'>, chunkResults: Array<{
    chunk: Pick<InspirationDigestChunk, 'index' | 'title'>;
    points: RawDigestPoint[];
}>): ChatMessage[];
/** 解析 map 阶段单块要点；allowedKeys 给定时只保留合法来源，非法来源 ID 丢弃。 */
export declare function parseInspirationMapResponse(raw: string, allowedKeys?: Set<string>): RawDigestPoint[];
/** 解析最终归纳结果，并把模型返回的来源 ID 映射为真实来源标签（未知 ID 丢弃并计数）。 */
export declare function parseInspirationDigestResponse(raw: string, sources: InspirationSource[]): ParsedInspirationDigest;
/** 统计引用来源数量，供 UI / 落盘说明展示。 */
export declare function inspirationDigestStats(result: Pick<ParsedInspirationDigest, 'insights' | 'unresolvedSourceCount'>): {
    insightCount: number;
    citedSourceCount: number;
    unresolvedSourceCount: number;
};
export interface InspirationDigestNoteMeta {
    scopeLabel: string;
    bookTitle: string;
    providerName?: string;
    model?: string;
    totalTokens?: number;
    chunkCount?: number;
    mode?: 'direct' | 'chunked';
    sourceCount: number;
    createdAt: number;
    truncated?: boolean;
}
export declare function formatInspirationDigestNote(result: ParsedInspirationDigest, meta: InspirationDigestNoteMeta): {
    title: string;
    content: string;
    tags: string[];
};
//# sourceMappingURL=inspiration.d.ts.map