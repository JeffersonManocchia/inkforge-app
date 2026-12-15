/**
 * 角色重要性：统一的可选档位、排序权重与关系图节点半径。
 * 人物列表按此排序，关系图用节点大小区分主次，避免主次不分。
 */
import type { CharacterImportance } from '../types.js';
export declare const CHARACTER_IMPORTANCES: CharacterImportance[];
/** 未设置重要性的角色排在最后；未知值同样排最后。 */
export declare function importanceRank(importance?: string): number;
/** 按重要性升序排序（稳定排序，同档保持原有顺序）。 */
export declare function sortCharactersByImportance<T extends {
    importance?: string;
}>(list: T[]): T[];
/** 关系图节点半径：主角更大、龙套更小，未设置时取默认值。 */
export declare function importanceRadius(importance?: string): number;
/** 用于展示的短标签级别：lead=主角级，support=重要配角，minor=龙套。 */
export declare function importanceLevel(importance?: string): 'lead' | 'support' | 'minor' | 'none';
//# sourceMappingURL=importance.d.ts.map