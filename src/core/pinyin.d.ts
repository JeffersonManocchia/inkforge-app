/** 取某字的全部无声调读音（去重）；非 CJK 基本区或无读音返回空数组。 */
export declare function pinyinReadings(ch: string): string[];
/** 两个字是否同音（忽略声调；任一读音相同即判定为同音）。 */
export declare function areHomophones(a: string, b: string): boolean;
//# sourceMappingURL=pinyin.d.ts.map