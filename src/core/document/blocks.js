/** 分块文档模型：正文按段落切块，统计与导出只走块，避免整章字符串反复扫描。 */
/** 中文码字语境下的字数：汉字、字母、数字各计 1，标点/空白不计。 */
export function countChineseWords(text) {
    let n = 0;
    for (const ch of text) {
        const c = ch.codePointAt(0);
        if ((c >= 0x4e00 && c <= 0x9fff) ||
            (c >= 0x3400 && c <= 0x4dbf) ||
            (c >= 0xf900 && c <= 0xfaff) ||
            (c >= 0x20000 && c <= 0x2ffff) ||
            (c >= 0x30 && c <= 0x39) ||
            (c >= 0x41 && c <= 0x5a) ||
            (c >= 0x61 && c <= 0x7a)) {
            n++;
        }
    }
    return n;
}
export function splitIntoBlocks(content) {
    return content.split(/\r?\n/).map((line, i) => ({
        id: `b${i}`,
        text: line,
        kind: line.trim() === '' ? 'divider' : 'paragraph',
    }));
}
export function joinBlocks(blocks) {
    return blocks.map((b) => b.text).join('\n');
}
/** FNV-1a 32bit，轻量内容哈希，足够做同步冲突检测。 */
export function contentHash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
}
/** 段落聚焦：返回光标所在段落的起止偏移。 */
export function paragraphRange(text, cursor) {
    const start = text.lastIndexOf('\n', cursor - 1) + 1;
    const nl = text.indexOf('\n', cursor);
    return { start, end: nl === -1 ? text.length : nl };
}
export function applyLayout(content, opt) {
    const indent = '　'.repeat(Math.max(0, opt.indentChars));
    const lines = content.split(/\r?\n/);
    const out = [];
    for (let line of lines) {
        line = line.replace(/\s+$/, opt.trimTrailingSpace ? '' : line);
        line = line.replace(/^[　 ]+/, '');
        if (line.trim() === '')
            continue;
        if (out.length > 0 && opt.blankBetweenParagraphs)
            out.push('');
        out.push(indent + line);
    }
    return out.join('\n');
}
/** 自动分章：按字数把超长正文切成多章。 */
export function autoSplitChapter(content, maxChars) {
    const blocks = splitIntoBlocks(content);
    const chunks = [];
    let cur = [];
    let count = 0;
    for (const b of blocks) {
        const n = countChineseWords(b.text);
        if (count + n > maxChars && cur.length > 0) {
            chunks.push(joinBlocks(cur));
            cur = [];
            count = 0;
        }
        cur.push(b);
        count += n;
    }
    if (cur.length)
        chunks.push(joinBlocks(cur));
    return chunks;
}
//# sourceMappingURL=blocks.js.map