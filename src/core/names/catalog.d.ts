/**
 * 取名器分类目录：主分类 + 子分类（子分类决定语料池与组合模板）。
 * 界面与算法共用这份定义，新增分类只需在此登记并在 generator.ts 补一个构建器。
 */
export type NameCategoryId = 'person' | 'place-cn' | 'place-other' | 'place-universe' | 'faction-east' | 'faction-west' | 'art' | 'equipment' | 'treasure';
export interface NameSubCategoryDef {
    id: string;
    label: string;
    hint?: string;
}
export interface NameCategoryDef {
    id: NameCategoryId;
    label: string;
    hint: string;
    subCategories: NameSubCategoryDef[];
}
export declare const NAME_CATEGORIES: NameCategoryDef[];
export declare function getCategory(id: string): NameCategoryDef;
export declare function getSubCategory(categoryId: string, subId?: string): NameSubCategoryDef;
//# sourceMappingURL=catalog.d.ts.map