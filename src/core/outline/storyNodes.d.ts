import type { OutlineNode, StoryNode, StoryNodeKeyPoint, StoryNodeLink } from '../types.js';
/** 节点完成度：由重要内容清单派生；清单为空时看 manualDone。 */
export interface StoryNodeProgress {
    total: number;
    done: number;
    /** 0-100 完成百分比（按已勾选重要内容数量） */
    pct: number;
    completed: boolean;
}
export declare function nodeProgress(node: Pick<StoryNode, 'keyPoints' | 'manualDone'>): StoryNodeProgress;
/**
 * 从一段重要内容描述中粗略切出可用于匹配的关键词（本地规则，无 AI）。
 * 优先按标点切分；较长片段会尝试去掉常见动词前缀，得到「退婚」「觉醒金手指」这类短语。
 */
export declare function extractKeywords(text: string): string[];
/** 某个重要内容的检测关键词：显式填写优先，否则自动提取。 */
export declare function keyPointKeywords(kp: Pick<StoryNodeKeyPoint, 'text' | 'keywords'>): string[];
export interface KeyPointMatch {
    id: string;
    matched: boolean;
    keywords: string[];
    hits: string[];
}
/**
 * 本地规则检测：章节正文是否已经出现各重要内容的关键词。
 * 结果只作为「建议」，由用户采纳后再勾选，不自动置完成，避免换说法/代称时误判。
 */
export declare function detectKeyPointMatches(text: string, keyPoints: StoryNodeKeyPoint[]): KeyPointMatch[];
export declare const STORY_NODE_LINK_KINDS: Array<{
    id: StoryNodeLink['kind'];
    label: string;
}>;
export declare function linkKindLabel(kind: StoryNodeLink['kind']): string;
/** 节点的状态（派生）：已完成 / 进行中（有内容或部分勾选）/ 未开始。 */
export declare function nodeStatus(node: Pick<StoryNode, 'keyPoints' | 'manualDone' | 'summary' | 'writingMs'>): 'done' | 'doing' | 'todo';
export interface OutlineToStoryDraft {
    title: string;
    summary: string;
}
/** 大纲节点 → 小说节点草稿：标题与补充内容直接作为节点标题与细纲；重要内容由作者后续自行补充。 */
export declare function outlineToStoryDraft(outline: Pick<OutlineNode, 'title' | 'content'>): OutlineToStoryDraft;
export interface StoryToOutlineDraft {
    title: string;
    content: string;
}
/**
 * 小说节点 → 大纲节点草稿：标题、细纲、重要内容清单、关联设定与节点信息整理成大纲的补充内容。
 * 输出为纯文本，便于在大纲/思维导图里继续编辑。
 */
export declare function storyNodeToOutlineDraft(node: Pick<StoryNode, 'title' | 'summary' | 'keyPoints' | 'links'> & Partial<Pick<StoryNode, 'dueDate' | 'plannedWords'>>): StoryToOutlineDraft;
//# sourceMappingURL=storyNodes.d.ts.map