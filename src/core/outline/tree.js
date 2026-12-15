export function buildTree(nodes) {
    const map = new Map();
    const roots = [];
    for (const n of nodes)
        map.set(n.id, { ...n, children: [] });
    for (const n of map.values()) {
        if (n.parentId && map.has(n.parentId))
            map.get(n.parentId).children.push(n);
        else
            roots.push(n);
    }
    return roots.sort((a, b) => a.order - b.order);
}
export function insertNode(nodes, parentId, title, id, bookId) {
    const siblings = nodes.filter((n) => n.parentId === parentId);
    return [
        ...nodes,
        {
            id,
            bookId,
            parentId,
            title,
            content: '',
            order: siblings.length,
            collapsed: false,
            colorIndex: depthOf(nodes, parentId) % 6,
            children: [],
        },
    ];
}
function depthOf(nodes, id) {
    let d = 0;
    let cur = id;
    while (cur) {
        const n = nodes.find((x) => x.id === cur);
        if (!n)
            break;
        d++;
        cur = n.parentId;
    }
    return d;
}
export function removeSubtree(nodes, id) {
    const remove = new Set([id]);
    let grew = true;
    while (grew) {
        grew = false;
        for (const n of nodes) {
            if (n.parentId && remove.has(n.parentId) && !remove.has(n.id)) {
                remove.add(n.id);
                grew = true;
            }
        }
    }
    return nodes.filter((n) => !remove.has(n.id));
}
export function layoutMindmap(nodes, opts = {}) {
    const colWidth = opts.colWidth ?? 220;
    const rowHeight = opts.rowHeight ?? 48;
    const originX = opts.originX ?? 60;
    const originY = opts.originY ?? 60;
    const roots = buildTree(nodes);
    const out = { nodes: [], edges: [], width: 0, height: 0 };
    let leafCursor = 0;
    const walk = (node, depth) => {
        const allChildren = (node.children ?? []).slice().sort((a, b) => a.order - b.order);
        // 折叠的节点不展开子节点，其自身占一个叶位；折叠状态与大纲视图共用。
        const children = node.collapsed ? [] : allChildren;
        let y;
        if (children.length === 0) {
            y = originY + leafCursor * rowHeight;
            leafCursor++;
        }
        else {
            const childYs = children.map((c) => walk(c, depth + 1));
            y = (childYs[0] + childYs[childYs.length - 1]) / 2;
        }
        if (depth > 0)
            out.edges.push({ from: node.parentId, to: node.id });
        out.nodes.push({
            id: node.id,
            title: node.title,
            x: originX + depth * colWidth,
            y,
            colorIndex: node.colorIndex,
            parentId: node.parentId,
            childCount: allChildren.length,
            hasChildren: allChildren.length > 0,
            collapsed: node.collapsed,
        });
        return y;
    };
    roots.forEach((r) => walk(r, 0));
    out.width = originX * 2 + Math.max(1, Math.max(...out.nodes.map((n) => n.x), 0)) + colWidth;
    out.height = Math.max(rowHeight * 2, leafCursor * rowHeight) + originY;
    return out;
}
//# sourceMappingURL=tree.js.map