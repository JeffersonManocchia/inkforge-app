/**
 * 正文校对：常见错别字提示 + 人物名疑似误写（依据人物卡姓名）。
 * 纯函数，无 UI 依赖；只给出建议与位置，是否替换由作者确认。
 *
 * 覆盖范围说明：
 * - 常见错别字采用「错误写法 → 正确写法」的保守词表（只收几乎总是写错的词/成语）。
 * - 人物名误写按人物卡姓名（含别名）逐字比对：仅当同长度候选词与某个姓名
 *   恰好相差 1 个字，且差异字同音（忽略声调，含多音字）或属于常见形近混淆组时才提示，
 *   避免大量误报。拼音表见 pinyin.ts（pinyin-pro 生成，覆盖 CJK 基本区）。
 */
export type ProofKind = 'typo' | 'character';
export interface ProofHit {
    start: number;
    end: number;
    /** 正文中的疑似错误写法 */
    wrong: string;
    /** 建议修改成的正确写法 */
    expected: string;
    kind: ProofKind;
    /** 人物名误写时关联的人物卡姓名 */
    character?: string;
    /** 中文说明（用于界面提示） */
    reason: string;
}
export interface ProofreadOptions {
    /** 人物卡姓名与别名列表（只取 2–6 字） */
    characterNames?: string[];
}
export interface CommonTypoEntry {
    wrong: string;
    right: string;
}
/** 保守的常见错别字词表：只收「错误写法几乎不成立」的词组/成语。 */
export declare const COMMON_TYPOS: CommonTypoEntry[];
/**
 * 常见形近 / 同音混淆字组（任一字符可互换的组）。
 * 组内忽略顺序、对称判定；用于人物名「只差一字」误写检测。
 */
export declare const CONFUSION_GROUPS: string[];
/** 两个字是否构成疑似误写：同组形近字，或同音字（忽略声调，多音字任一读音相同即可）。 */
export declare function areConfusable(a: string, b: string): boolean;
/** 扫描正文中的常见错别字（词表匹配，返回所有出现位置）。 */
export declare function findCommonTypos(text: string, dict?: CommonTypoEntry[]): ProofHit[];
/**
 * 依据人物卡姓名（含别名）检测疑似人物名误写：
 * 同长度候选词与某个姓名恰好相差 1 个字，且差异字属于常见形近/同音混淆组；
 * 候选词本身是另一张人物卡姓名/别名时视为正确，不提示。
 */
export declare function findCharacterTypos(text: string, names: string[]): ProofHit[];
/** 合并常见错别字与人物名误写，按位置排序并去除重叠（保留更长者）。 */
export declare function proofreadText(text: string, opts?: ProofreadOptions): ProofHit[];
/** 按命中位置替换为 expected（会校验原文切片，位置失效时返回 ok:false）。 */
export declare function applyProofFix(text: string, hit: Pick<ProofHit, 'start' | 'end' | 'wrong' | 'expected'>): {
    text: string;
    ok: boolean;
};
//# sourceMappingURL=proofread.d.ts.map