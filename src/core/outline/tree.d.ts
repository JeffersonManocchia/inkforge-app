/**
 * 大纲树：同一份树数据驱动「幕布式折叠大纲」与「思维导图」双视图。
 * 提供树的增删、排序、折叠、以及 mindmap 布局计算（纯数据，不含渲染）。
 */
import type { ID, OutlineNode } from '../types.js';
export declare function buildTree(nodes: OutlineNode[]): OutlineNode[];
export declare function insertNode(nodes: OutlineNode[], parentId: ID | null, title: string, id: ID, bookId: ID): OutlineNode[];
export declare function removeSubtree(nodes: OutlineNode[], id: ID): OutlineNode[];
/** 思维导图布局节点：附带折叠状态与子节点数，供画布渲染展开/收起控件。 */
export interface MindmapNode {
    id: ID;
    title: string;
    x: number;
    y: number;
    colorIndex: number;
    parentId: ID | null;
    /** 实际拥有的子节点数（折叠时仍为真实数量）。 */
    childCount: number;
    hasChildren: boolean;
    collapsed: boolean;
}
/** 思维导图布局：横向树，返回每个节点的坐标（供 SVG 渲染）。 */
export interface MindmapLayout {
    nodes: MindmapNode[];
    edges: Array<{
        from: ID;
        to: ID;
    }>;
    width: number;
    height: number;
}
export declare function layoutMindmap(nodes: OutlineNode[], opts?: {
    colWidth?: number;
    rowHeight?: number;
    originX?: number;
    originY?: number;
}): MindmapLayout;
//# sourceMappingURL=tree.d.ts.map