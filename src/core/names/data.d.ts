/**
 * 汉字字义库：人名字常用字，含字义、意象、性别倾向。
 * 寓意由「单字义 + 组合意象」规则生成，而非随机拼字。
 */
export interface CharEntry {
    char: string;
    meaning: string;
    imagery: string;
    gender: 'm' | 'f' | 'n';
}
export declare const NAME_CHARS: CharEntry[];
export declare const SURNAMES: string[];
//# sourceMappingURL=data.d.ts.map