import { NAME_CATEGORIES, getCategory, getSubCategory, type NameCategoryId } from './catalog.js';
export { NAME_CATEGORIES, getCategory, getSubCategory };
export type { NameCategoryId };
export interface NamePart {
    text: string;
    role: string;
    note: string;
}
export interface GeneratedName {
    full: string;
    category: NameCategoryId;
    categoryLabel: string;
    subCategory: string;
    subCategoryLabel: string;
    gender?: 'm' | 'f' | 'n';
    surname?: string;
    given?: string;
    meaning: string;
    summary: string;
    parts: NamePart[];
    chars: Array<{
        char: string;
        meaning: string;
        imagery: string;
    }>;
    tags: string[];
}
export interface GenerateOptions {
    category?: NameCategoryId | string;
    subCategory?: string;
    gender?: 'm' | 'f' | 'n';
}
export declare function generateName(category?: NameCategoryId | string, subCategory?: string, gender?: 'm' | 'f' | 'n'): GeneratedName;
/** 按分类批量生成，自动去重。 */
export declare function generateNameBatch(count: number, opts?: GenerateOptions): GeneratedName[];
/** 兼容旧接口：人物取名。 */
export declare function generateNames(count: number, gender?: 'm' | 'f' | 'n'): GeneratedName[];
/** 按相同语素找同类名字（供「相似取名」使用）。 */
export declare function similarNames(name: GeneratedName, limit?: number): GeneratedName[];
//# sourceMappingURL=generator.d.ts.map