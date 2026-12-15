/**
 * 取名器语料库：按「语素 = 文本 + 释义」组织，供 generator.ts 组合并生成释义。
 * 数据取材方向：古地名/山水通名、星宿与神话、仙侠宗门与功法套路、西幻势力、
 * 中医药材、天材地宝、冷热兵器等常见网文语汇。规则说明见 docs/naming-rules.md。
 */
export interface Morpheme {
    text: string;
    note: string;
}
/** 解析 "文本:释义 文本:释义" 形式的紧凑语料。 */
export declare function m(dsl: string): Morpheme[];
export declare const PLACE_CN_ANCIENT_PREFIX: Morpheme[];
export declare const PLACE_CN_XIANXIA_PREFIX: Morpheme[];
export declare const PLACE_CN_MODERN_PREFIX: Morpheme[];
export declare const PLACE_CN_SUFFIX_MODERN: Morpheme[];
export declare const PLACE_CN_SUFFIX: Morpheme[];
export declare const PLACE_FOREIGN_PREFIX: Morpheme[];
export declare const PLACE_FOREIGN_SUFFIX_CITY: Morpheme[];
export declare const PLACE_FOREIGN_SUFFIX_WILD: Morpheme[];
export declare const STAR_PREFIX: Morpheme[];
export declare const PLANET_SUFFIX: Morpheme[];
export declare const GALAXY_SUFFIX: Morpheme[];
export declare const CONSTELLATION_SUFFIX: Morpheme[];
export declare const FACTION_EAST_PREFIX: Morpheme[];
export declare const FACTION_EAST_SUFFIX_ZONGMEN: Morpheme[];
export declare const FACTION_EAST_SUFFIX_FAMILY: Morpheme[];
export declare const FACTION_EAST_SUFFIX_CULT: Morpheme[];
export declare const FACTION_EAST_SUFFIX_DYNASTY: Morpheme[];
export declare const FACTION_WEST_PREFIX: Morpheme[];
export declare const FACTION_WEST_SUFFIX_CHURCH: Morpheme[];
export declare const FACTION_WEST_SUFFIX_GUILD: Morpheme[];
export declare const FACTION_WEST_SUFFIX_ACADEMY: Morpheme[];
export declare const FACTION_WEST_SUFFIX_KINGDOM: Morpheme[];
export declare const FACTION_WEST_SUFFIX_ORDER: Morpheme[];
export declare const GONGFA_PREFIX: Morpheme[];
export declare const GONGFA_ACTION: Morpheme[];
export declare const GONGFA_SUFFIX: Morpheme[];
export declare const XINFA_PREFIX: Morpheme[];
export declare const XINFA_SUFFIX: Morpheme[];
export declare const WUJI_PREFIX: Morpheme[];
export declare const WUJI_SUFFIX_SKILL: Morpheme[];
export declare const LINGJI_ELEMENT: Morpheme[];
export declare const LINGJI_ACTION: Morpheme[];
export declare const LINGJI_SUFFIX: Morpheme[];
export declare const MAGIC_PREFIX: Morpheme[];
export declare const MAGIC_SUFFIX: Morpheme[];
export declare const DAN_PREFIX: Morpheme[];
export declare const DAN_EFFECT: Morpheme[];
export declare const DAN_SUFFIX: Morpheme[];
export declare const TALISMAN_PREFIX: Morpheme[];
export declare const TALISMAN_EFFECT: Morpheme[];
export declare const TALISMAN_SUFFIX: Morpheme[];
export declare const FORMATION_PREFIX: Morpheme[];
export declare const FORMATION_SUFFIX: Morpheme[];
export declare const ARTIFACT_PREFIX: Morpheme[];
export declare const ARTIFACT_MOD: Morpheme[];
export declare const ARTIFACT_SUFFIX: Morpheme[];
export declare const HOTGUN_PREFIX: Morpheme[];
export declare const HOTGUN_SUFFIX: Morpheme[];
export declare const HOTGUN_MODEL: Morpheme[];
export declare const COLDWEAPON_PREFIX: Morpheme[];
export declare const COLDWEAPON_SUFFIX: Morpheme[];
export declare const HERB_PREFIX: Morpheme[];
export declare const HERB_SUFFIX: Morpheme[];
export declare const MINERAL_PREFIX: Morpheme[];
export declare const MINERAL_SUFFIX: Morpheme[];
export declare const FIRE_PREFIX: Morpheme[];
export declare const FIRE_SUFFIX: Morpheme[];
//# sourceMappingURL=pools.d.ts.map