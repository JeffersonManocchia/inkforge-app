/**
 * 人物关系图：人物卡片 + 关系网络的共享逻辑。
 * 提供力导向布局的简化实现（纯数据），桌面端用 SVG 渲染。
 */
import type { Character, CharacterRelation, ID } from '../types.js';
export interface GraphNode {
    id: ID;
    name: string;
    color: string;
    x: number;
    y: number;
    /** 角色重要性（可空），用于图上的档位徽标。 */
    importance?: string;
    /** 节点半径：由角色重要性换算，主角更大。 */
    radius: number;
}
export interface GraphEdge {
    id: ID;
    from: ID;
    to: ID;
    kind: string;
    label: string;
}
export interface GraphLayout {
    nodes: GraphNode[];
    edges: GraphEdge[];
}
/** 环形初始布局 + 若干次斥力迭代，足够中小规模人物关系图使用。 */
export declare function layoutGraph(characters: Character[], relations: CharacterRelation[], opts?: {
    cx?: number;
    cy?: number;
    radius?: number;
    iterations?: number;
}): GraphLayout;
/** 正文人物高亮：找出文本中出现的所有人物名（含别名）。 */
export declare function highlightCharacters(text: string, characters: Character[]): {
    start: number;
    end: number;
    name: string;
    characterId: ID;
}[];
//# sourceMappingURL=graph.d.ts.map