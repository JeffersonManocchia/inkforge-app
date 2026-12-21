/**
 * 敏感词检测：内置一份常见的低质/违规词示例，支持叠加用户自定义词库
 * （可通过联网从用户配置的词库链接更新，见桌面端敏感词面板）。
 * 说明：内置词仅覆盖广告引流、低俗擦边、暴力违禁、辱骂等通用类别，不含时政类；
 * 各平台正式审核规则请以目标平台最新公告为准，用联网更新替换为平台词库。
 */
export interface SensitiveHit {
    word: string;
    index: number;
    context: string;
}
export declare const BUILTIN_SENSITIVE_WORDS: string[];
export interface SensitiveScanResult {
    hits: SensitiveHit[];
    /** 命中的不同词数量 */
    wordCount: number;
    /** 命中的总次数 */
    total: number;
}
/** 在文本中查找敏感词命中位置（忽略大小写，每个词最多记录 50 处，最多返回 500 条）。 */
export declare function findSensitiveHits(text: string, words: string[]): SensitiveHit[];
/** 扫描并汇总命中情况。 */
export declare function scanSensitive(text: string, words: string[]): SensitiveScanResult;
/**
 * 解析联网获取的词库文本：支持 JSON（字符串数组、{ words: [] }、{ data: [] }）或每行一个词。
 * 自动去重、去空、过滤异常长度（>30 字）。
 */
export declare function parseSensitiveWordList(raw: string): string[];
//# sourceMappingURL=sensitive.d.ts.map