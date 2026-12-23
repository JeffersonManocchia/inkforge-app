import { contentHash } from '../document/blocks.js';
import { BUILTIN_PRESETS } from '../format/presets.js';
/** 应用顺序：父级在前（书籍 → 卷 → 章 → 其它），删除按相同顺序处理。 */
export const SYNC_COLLECTIONS = [
    'book',
    'volume',
    'chapter',
    'character',
    'relation',
    'outline',
    'storyNode',
    'inspiration',
    'version',
    'session',
    'favoriteName',
    'preset',
    'setting',
];
/** 「不存在」与「已删除墓碑」在合并时使用的哨兵状态（不会与真实哈希冲突：哈希是 8 位十六进制）。 */
const ABSENT = '~absent';
const DELETED = '~del';
export const SYNC_SETTING_IDS = [
    'sensitiveWords',
    'pomodoro',
    'feeSettings',
    'chapterNumberStyle',
    'favoriteNamesOrder',
];
export function createEmptySyncBase() {
    return { lastSeq: 0, hashes: {}, fieldHashes: {} };
}
export function syncKey(collection, itemId) {
    return `${collection}:${itemId}`;
}
function parseKey(key) {
    const i = key.indexOf(':');
    return {
        collection: (i < 0 ? key : key.slice(0, i)),
        itemId: i < 0 ? '' : key.slice(i + 1),
    };
}
/** 稳定序列化：对象键按字典序排序、跳过 undefined 字段，保证两端 / 不同 JS 引擎得到同一字符串。 */
export function stableStringify(value) {
    if (value === null || value === undefined)
        return 'null';
    const t = typeof value;
    if (t === 'number')
        return Number.isFinite(value) ? JSON.stringify(value) : 'null';
    if (t === 'string' || t === 'boolean')
        return JSON.stringify(value);
    if (Array.isArray(value)) {
        return `[${value.map((v) => (v === undefined ? 'null' : stableStringify(v))).join(',')}]`;
    }
    if (t === 'object') {
        const obj = value;
        const keys = Object.keys(obj)
            .filter((k) => obj[k] !== undefined)
            .sort();
        return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
    }
    return 'null';
}
/** 同步记录内容哈希：FNV-1a（core contentHash）× 稳定序列化。 */
export function hashSyncData(data) {
    return contentHash(stableStringify(data));
}
/** 记录顶层字段哈希（字段名 → 哈希）；数组 / 原始值等非对象数据返回空表。 */
function fieldHashesOf(data) {
    const o = asObj(data);
    const out = {};
    for (const k of Object.keys(o)) {
        if (o[k] !== undefined)
            out[k] = hashSyncData(o[k]);
    }
    return out;
}
function asObj(v) {
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}
/** 复制对象并去掉 undefined 字段（对应 JSON 传输后的形态，保证本地 / 远端哈希一致）。 */
function compact(obj) {
    const out = {};
    for (const key of Object.keys(obj)) {
        const v = obj[key];
        if (v !== undefined)
            out[key] = v;
    }
    return out;
}
function timeOf(data) {
    const t = asObj(data).updatedAt;
    return typeof t === 'number' && Number.isFinite(t) ? t : NaN;
}
function itemTime(data, now) {
    const t = timeOf(data);
    return Number.isFinite(t) ? t : now;
}
/** 收藏名字没有 id：用「分类 + 子分类 + 名字」派生稳定 itemId。 */
export function favoriteNameItemId(n) {
    return `nf_${contentHash(`${n.category}|${n.subCategory}|${n.full}`)}`;
}
const BUILTIN_PRESET_IDS = new Set(BUILTIN_PRESETS.map((p) => p.id));
// ------------------------------------------------------------------ 记录抽取
function pickBook(book) {
    return compact({
        id: book.id,
        title: book.title,
        author: book.author,
        genre: book.genre,
        description: book.description,
        targetWords: book.targetWords,
        lastChapterId: book.lastChapterId,
        createdAt: book.createdAt,
        updatedAt: book.updatedAt,
    });
}
function pickVolume(v) {
    return compact({ id: v.id, bookId: v.bookId, title: v.title, order: v.order });
}
function pickChapter(c) {
    return compact({
        id: c.id,
        volumeId: c.volumeId,
        title: c.title,
        content: c.content,
        contentHtml: c.contentHtml,
        order: c.order,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        rev: c.rev,
        hash: c.hash,
    });
}
function pickCharacter(c) {
    return compact({
        id: c.id,
        bookId: c.bookId,
        name: c.name,
        gender: c.gender,
        age: c.age,
        role: c.role,
        importance: c.importance,
        faction: c.faction,
        appearance: c.appearance,
        personality: c.personality,
        background: c.background,
        description: c.description,
        color: c.color,
        aliases: c.aliases,
        x: c.x,
        y: c.y,
    });
}
function pickRelation(r) {
    return compact({ id: r.id, bookId: r.bookId, from: r.from, to: r.to, kind: r.kind, label: r.label });
}
function pickOutline(n) {
    return compact({
        id: n.id,
        bookId: n.bookId,
        parentId: n.parentId,
        title: n.title,
        content: n.content,
        order: n.order,
        collapsed: n.collapsed,
        colorIndex: n.colorIndex,
        sourceStoryNodeId: n.sourceStoryNodeId,
    });
}
function pickStoryNode(n) {
    return compact({
        id: n.id,
        bookId: n.bookId,
        volumeId: n.volumeId,
        title: n.title,
        summary: n.summary,
        keyPoints: Array.isArray(n.keyPoints) ? n.keyPoints : [],
        manualDone: n.manualDone,
        dueDate: n.dueDate,
        chapterIds: n.chapterIds,
        sourceOutlineId: n.sourceOutlineId,
        plannedWords: n.plannedWords,
        writingMs: n.writingMs,
        links: Array.isArray(n.links) ? n.links : [],
        tags: n.tags,
        order: n.order,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
    });
}
function pickInspiration(n) {
    return compact({
        id: n.id,
        bookId: n.bookId,
        title: n.title,
        content: n.content,
        tags: n.tags,
        pinned: n.pinned,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
    });
}
function pickVersion(v) {
    return compact({
        id: v.id,
        chapterId: v.chapterId,
        bookId: v.bookId,
        content: v.content,
        contentHtml: v.contentHtml,
        createdAt: v.createdAt,
        label: v.label,
        words: v.words,
    });
}
function pickSession(s) {
    return compact({
        id: s.id,
        bookId: s.bookId,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        charsAdded: s.charsAdded,
        charsDeleted: s.charsDeleted,
        activeMs: s.activeMs,
        idleMs: s.idleMs,
        chapterId: s.chapterId,
    });
}
function pickPreset(p) {
    return compact({ ...p });
}
function settingValue(project, id) {
    switch (id) {
        case 'sensitiveWords':
            return Array.isArray(project.sensitiveWords) ? [...project.sensitiveWords] : [];
        case 'pomodoro':
            return project.pomodoro ?? { focusMin: 25, breakMin: 5, records: [] };
        case 'feeSettings':
            return project.feeSettings ?? { pricePerK: 30, dailyWords: 4000, daysPerMonth: 30 };
        case 'chapterNumberStyle':
            return project.chapterNumberStyle === 'arabic' ? 'arabic' : 'cn';
        case 'favoriteNamesOrder':
            return (project.favoriteNames ?? []).map(favoriteNameItemId);
    }
}
/**
 * 把整份项目拆成同步记录。
 * 不参与同步的字段：当前书 / 当前章 / 打开的标签（设备本地界面状态）、`lastCloudSyncAt`（本地同步元数据）、
 * 书籍封面本地路径 `coverPath`、敏感词来源 URL（仅桌面端使用）、内置排版预设、运行时大纲 children、AI 配置（本就不在 ProjectData 内）。
 */
export function extractSyncRecords(project) {
    const out = [];
    const add = (collection, itemId, data) => {
        out.push({ key: syncKey(collection, itemId), collection, itemId, hash: hashSyncData(data), data });
    };
    for (const book of project.books ?? []) {
        add('book', book.id, pickBook(book));
        for (const vol of book.volumes ?? []) {
            add('volume', vol.id, pickVolume(vol));
            for (const ch of vol.chapters ?? [])
                add('chapter', ch.id, pickChapter(ch));
        }
    }
    for (const c of project.characters ?? [])
        add('character', c.id, pickCharacter(c));
    for (const r of project.relations ?? [])
        add('relation', r.id, pickRelation(r));
    for (const o of project.outlines ?? [])
        add('outline', o.id, pickOutline(o));
    for (const n of project.storyNodes ?? [])
        add('storyNode', n.id, pickStoryNode(n));
    for (const n of project.inspirations ?? [])
        add('inspiration', n.id, pickInspiration(n));
    for (const v of project.history ?? [])
        add('version', v.id, pickVersion(v));
    for (const s of project.sessions ?? [])
        add('session', s.id, pickSession(s));
    for (const n of project.favoriteNames ?? [])
        add('favoriteName', favoriteNameItemId(n), compact({ ...n }));
    for (const p of project.presets ?? []) {
        if (BUILTIN_PRESET_IDS.has(p.id))
            continue;
        add('preset', p.id, pickPreset(p));
    }
    for (const id of SYNC_SETTING_IDS)
        add('setting', id, settingValue(project, id));
    return out;
}
/**
 * 是否为「未改动过的示例项目」：首启自动生成的《我的新书》（或空项目），
 * 没有任何自建内容与设置改动。用于避免第一次登录同步时把示例书推到云端 / 让新设备先用上云端数据。
 */
export function isStarterProject(project) {
    if ((project.characters?.length ?? 0) > 0 ||
        (project.relations?.length ?? 0) > 0 ||
        (project.outlines?.length ?? 0) > 0 ||
        (project.storyNodes?.length ?? 0) > 0 ||
        (project.inspirations?.length ?? 0) > 0 ||
        (project.history?.length ?? 0) > 0 ||
        (project.sessions?.length ?? 0) > 0 ||
        (project.favoriteNames?.length ?? 0) > 0 ||
        (project.sensitiveWords?.length ?? 0) > 0) {
        return false;
    }
    if ((project.chapterNumberStyle ?? 'cn') !== 'cn')
        return false;
    if ((project.presets ?? []).some((p) => !BUILTIN_PRESET_IDS.has(p.id)))
        return false;
    const pomo = project.pomodoro;
    if (pomo && (pomo.focusMin !== 25 || pomo.breakMin !== 5 || (pomo.records?.length ?? 0) > 0))
        return false;
    const fee = project.feeSettings;
    if (fee && (fee.pricePerK !== 30 || fee.dailyWords !== 4000 || fee.daysPerMonth !== 30))
        return false;
    const books = project.books ?? [];
    if (books.length === 0)
        return true;
    if (books.length > 1)
        return false;
    const b = books[0];
    if (b.title !== '我的新书' || b.author !== '作者')
        return false;
    if (!Array.isArray(b.volumes) || b.volumes.length !== 2)
        return false;
    if (b.volumes[0].title !== '第一卷 初入江湖' || b.volumes[1].title !== '第二卷 风起云涌')
        return false;
    const chapters = b.volumes.flatMap((v) => v.chapters ?? []);
    if (chapters.length !== 3)
        return false;
    if (chapters[0].title !== '第一章' || chapters[1].title !== '第二章 无名剑客')
        return false;
    if (chapters.some((c) => (c.content && c.content.trim().length > 0) || c.contentHtml))
        return false;
    return true;
}
function cloneProject(p) {
    return {
        ...p,
        books: (p.books ?? []).map((b) => ({
            ...b,
            volumes: (b.volumes ?? []).map((v) => ({ ...v, chapters: [...(v.chapters ?? [])] })),
        })),
        characters: [...(p.characters ?? [])],
        relations: [...(p.relations ?? [])],
        outlines: [...(p.outlines ?? [])],
        storyNodes: [...(p.storyNodes ?? [])],
        history: [...(p.history ?? [])],
        inspirations: [...(p.inspirations ?? [])],
        sessions: [...(p.sessions ?? [])],
        presets: [...(p.presets ?? [])],
        favoriteNames: [...(p.favoriteNames ?? [])],
        sensitiveWords: [...(p.sensitiveWords ?? [])],
        pomodoro: p.pomodoro ? { ...p.pomodoro, records: [...(p.pomodoro.records ?? [])] } : p.pomodoro,
        feeSettings: p.feeSettings ? { ...p.feeSettings } : mergeFeeDefaults(p.feeSettings),
    };
}
function mergeFeeDefaults(_saved) {
    return { pricePerK: 30, dailyWords: 4000, daysPerMonth: 30 };
}
function emptyProjectData() {
    return {
        version: 2,
        books: [],
        characters: [],
        relations: [],
        outlines: [],
        sessions: [],
        presets: [],
        favoriteNames: [],
        history: [],
        inspirations: [],
        sensitiveWords: [],
        pomodoro: { focusMin: 25, breakMin: 5, records: [] },
        feeSettings: { pricePerK: 30, dailyWords: 4000, daysPerMonth: 30 },
        storyNodes: [],
        chapterNumberStyle: 'cn',
    };
}
function locateChapter(draft, chapterId) {
    for (const book of draft.books) {
        for (const volume of book.volumes) {
            const index = volume.chapters.findIndex((c) => c.id === chapterId);
            if (index >= 0)
                return { book, volume, index };
        }
    }
    return null;
}
function findVolume(draft, volumeId) {
    for (const book of draft.books) {
        const volume = book.volumes.find((v) => v.id === volumeId);
        if (volume)
            return { book, volume };
    }
    return null;
}
function upsertFlat(list, item) {
    const i = list.findIndex((x) => x.id === item.id);
    if (i >= 0)
        list[i] = item;
    else
        list.push(item);
}
function applyUpsert(draft, collection, itemId, data, summary) {
    const d = asObj(data);
    switch (collection) {
        case 'book': {
            const i = draft.books.findIndex((b) => b.id === itemId);
            if (i >= 0) {
                const prev = draft.books[i];
                draft.books[i] = { ...prev, ...d, id: prev.id, volumes: prev.volumes };
            }
            else {
                const volumes = Array.isArray(d.volumes) ? d.volumes : [];
                draft.books.push({
                    ...d,
                    id: itemId,
                    title: typeof d.title === 'string' ? d.title : '未命名',
                    author: typeof d.author === 'string' ? d.author : '',
                    createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0,
                    updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
                    volumes,
                });
            }
            summary.upserts++;
            return;
        }
        case 'volume': {
            const existing = findVolume(draft, itemId);
            if (existing) {
                const prev = existing.volume;
                const next = {
                    ...prev,
                    ...d,
                    id: prev.id,
                    chapters: prev.chapters,
                };
                const targetBook = draft.books.find((b) => b.id === next.bookId);
                if (targetBook && targetBook.id !== existing.book.id) {
                    existing.book.volumes = existing.book.volumes.filter((v) => v.id !== itemId);
                    targetBook.volumes.push(next);
                }
                else {
                    next.bookId = existing.book.id;
                    const idx = existing.book.volumes.findIndex((v) => v.id === itemId);
                    if (idx >= 0)
                        existing.book.volumes[idx] = next;
                }
                summary.upserts++;
                return;
            }
            const bookId = typeof d.bookId === 'string' ? d.bookId : '';
            const book = draft.books.find((b) => b.id === bookId);
            if (!book) {
                summary.skipped++;
                return;
            }
            book.volumes.push({
                ...d,
                id: itemId,
                bookId,
                title: typeof d.title === 'string' ? d.title : '未命名卷',
                order: typeof d.order === 'number' ? d.order : book.volumes.length,
                chapters: [],
            });
            summary.upserts++;
            return;
        }
        case 'chapter': {
            const ch = { ...d, id: itemId };
            const located = locateChapter(draft, itemId);
            const target = typeof ch.volumeId === 'string' ? findVolume(draft, ch.volumeId) : null;
            if (located) {
                if (target && target.volume.id !== located.volume.id) {
                    located.volume.chapters.splice(located.index, 1);
                    target.volume.chapters.push(ch);
                }
                else {
                    ch.volumeId = located.volume.id;
                    located.volume.chapters[located.index] = ch;
                }
                summary.upserts++;
                return;
            }
            if (!target) {
                summary.skipped++;
                return;
            }
            target.volume.chapters.push(ch);
            summary.upserts++;
            return;
        }
        case 'character':
            upsertFlat(draft.characters, { ...d, id: itemId });
            summary.upserts++;
            return;
        case 'relation':
            upsertFlat(draft.relations, { ...d, id: itemId });
            summary.upserts++;
            return;
        case 'outline':
            upsertFlat(draft.outlines, { ...d, id: itemId, children: [] });
            summary.upserts++;
            return;
        case 'storyNode':
            upsertFlat(draft.storyNodes, {
                ...d,
                id: itemId,
                keyPoints: Array.isArray(d.keyPoints) ? d.keyPoints : [],
                links: Array.isArray(d.links) ? d.links : [],
            });
            summary.upserts++;
            return;
        case 'inspiration':
            upsertFlat(draft.inspirations, { ...d, id: itemId });
            summary.upserts++;
            return;
        case 'version':
            upsertFlat(draft.history, { ...d, id: itemId });
            summary.upserts++;
            return;
        case 'session':
            upsertFlat(draft.sessions, { ...d, id: itemId });
            summary.upserts++;
            return;
        case 'favoriteName': {
            const name = { ...d };
            const i = draft.favoriteNames.findIndex((x) => favoriteNameItemId(x) === itemId);
            if (i >= 0)
                draft.favoriteNames[i] = name;
            else
                draft.favoriteNames.push(name);
            summary.upserts++;
            return;
        }
        case 'preset': {
            if (BUILTIN_PRESET_IDS.has(itemId)) {
                summary.skipped++;
                return;
            }
            const preset = { ...d, id: itemId };
            const i = draft.presets.findIndex((p) => p.id === itemId);
            if (i >= 0)
                draft.presets[i] = preset;
            else
                draft.presets.push(preset);
            summary.upserts++;
            return;
        }
        case 'setting': {
            if (itemId === 'sensitiveWords') {
                draft.sensitiveWords = Array.isArray(data) ? data.filter((w) => typeof w === 'string') : [];
                summary.upserts++;
                return;
            }
            if (itemId === 'pomodoro') {
                const p = asObj(data);
                const records = Array.isArray(p.records) ? p.records : [];
                draft.pomodoro = {
                    focusMin: typeof p.focusMin === 'number' ? p.focusMin : 25,
                    breakMin: typeof p.breakMin === 'number' ? p.breakMin : 5,
                    records,
                };
                summary.upserts++;
                return;
            }
            if (itemId === 'feeSettings') {
                const f = asObj(data);
                draft.feeSettings = {
                    pricePerK: typeof f.pricePerK === 'number' ? f.pricePerK : 30,
                    dailyWords: typeof f.dailyWords === 'number' ? f.dailyWords : 4000,
                    daysPerMonth: typeof f.daysPerMonth === 'number' ? f.daysPerMonth : 30,
                };
                summary.upserts++;
                return;
            }
            if (itemId === 'chapterNumberStyle') {
                const style = data === 'arabic' ? 'arabic' : 'cn';
                draft.chapterNumberStyle = style;
                summary.upserts++;
                return;
            }
            if (itemId === 'favoriteNamesOrder') {
                const ids = Array.isArray(data) ? data.filter((x) => typeof x === 'string') : [];
                if (ids.length) {
                    const byId = new Map(draft.favoriteNames.map((n) => [favoriteNameItemId(n), n]));
                    const ordered = [];
                    for (const id of ids) {
                        const n = byId.get(id);
                        if (n) {
                            ordered.push(n);
                            byId.delete(id);
                        }
                    }
                    for (const n of byId.values())
                        ordered.push(n);
                    draft.favoriteNames = ordered;
                }
                summary.upserts++;
                return;
            }
            summary.skipped++;
            return;
        }
        default:
            summary.skipped++;
    }
}
function applyDelete(draft, collection, itemId, summary) {
    switch (collection) {
        case 'book': {
            const before = draft.books.length;
            draft.books = draft.books.filter((b) => b.id !== itemId);
            if (draft.books.length === before)
                summary.skipped++;
            else
                summary.deletes++;
            return;
        }
        case 'volume': {
            let removed = false;
            for (const book of draft.books) {
                const before = book.volumes.length;
                book.volumes = book.volumes.filter((v) => v.id !== itemId);
                if (book.volumes.length !== before)
                    removed = true;
            }
            if (removed)
                summary.deletes++;
            else
                summary.skipped++;
            return;
        }
        case 'chapter': {
            const located = locateChapter(draft, itemId);
            if (!located) {
                summary.skipped++;
                return;
            }
            located.volume.chapters.splice(located.index, 1);
            summary.deletes++;
            return;
        }
        case 'character': {
            const before = draft.characters.length;
            draft.characters = draft.characters.filter((x) => x.id !== itemId);
            if (before === draft.characters.length)
                summary.skipped++;
            else
                summary.deletes++;
            return;
        }
        case 'relation': {
            const before = draft.relations.length;
            draft.relations = draft.relations.filter((x) => x.id !== itemId);
            if (before === draft.relations.length)
                summary.skipped++;
            else
                summary.deletes++;
            return;
        }
        case 'outline': {
            const before = draft.outlines.length;
            draft.outlines = draft.outlines.filter((x) => x.id !== itemId);
            if (before === draft.outlines.length)
                summary.skipped++;
            else
                summary.deletes++;
            return;
        }
        case 'storyNode': {
            const before = draft.storyNodes.length;
            draft.storyNodes = draft.storyNodes.filter((x) => x.id !== itemId);
            if (before === draft.storyNodes.length)
                summary.skipped++;
            else
                summary.deletes++;
            return;
        }
        case 'inspiration': {
            const before = draft.inspirations.length;
            draft.inspirations = draft.inspirations.filter((x) => x.id !== itemId);
            if (before === draft.inspirations.length)
                summary.skipped++;
            else
                summary.deletes++;
            return;
        }
        case 'version': {
            const before = draft.history.length;
            draft.history = draft.history.filter((x) => x.id !== itemId);
            if (before === draft.history.length)
                summary.skipped++;
            else
                summary.deletes++;
            return;
        }
        case 'session': {
            const before = draft.sessions.length;
            draft.sessions = draft.sessions.filter((x) => x.id !== itemId);
            if (before === draft.sessions.length)
                summary.skipped++;
            else
                summary.deletes++;
            return;
        }
        case 'favoriteName': {
            const before = draft.favoriteNames.length;
            draft.favoriteNames = draft.favoriteNames.filter((x) => favoriteNameItemId(x) !== itemId);
            if (before === draft.favoriteNames.length)
                summary.skipped++;
            else
                summary.deletes++;
            return;
        }
        case 'preset': {
            const before = draft.presets.length;
            draft.presets = draft.presets.filter((p) => p.id !== itemId || BUILTIN_PRESET_IDS.has(p.id));
            if (before === draft.presets.length)
                summary.skipped++;
            else
                summary.deletes++;
            return;
        }
        default:
            summary.skipped++;
    }
}
function applyPlan(project, ops, pendingCopies, now) {
    const draft = cloneProject(project);
    const summary = { upserts: 0, deletes: 0, skipped: 0 };
    const rank = (c) => {
        const i = SYNC_COLLECTIONS.indexOf(c);
        return i < 0 ? SYNC_COLLECTIONS.length : i;
    };
    const upserts = ops.filter((o) => !o.deleted).sort((a, b) => rank(a.collection) - rank(b.collection));
    const deletes = ops.filter((o) => o.deleted).sort((a, b) => rank(a.collection) - rank(b.collection));
    let structureTouched = false;
    for (const op of upserts) {
        if (op.collection === 'book' || op.collection === 'volume' || op.collection === 'chapter')
            structureTouched = true;
        applyUpsert(draft, op.collection, op.itemId, op.data, summary);
    }
    for (const op of deletes) {
        if (op.collection === 'book' || op.collection === 'volume' || op.collection === 'chapter')
            structureTouched = true;
        applyDelete(draft, op.collection, op.itemId, summary);
    }
    // 冲突副本章节：插到胜者当前所在卷的末尾
    const copies = [];
    for (const pc of pendingCopies) {
        const located = locateChapter(draft, pc.winnerChapterId);
        if (!located)
            continue;
        const loserContent = typeof pc.loser.content === 'string' ? pc.loser.content : '';
        const loserTitle = typeof pc.loser.title === 'string' && pc.loser.title.trim() ? pc.loser.title.trim() : '未命名章节';
        const baseTitle = `${loserTitle}（云端冲突副本）`;
        let title = baseTitle;
        let n = 2;
        while (located.volume.chapters.some((c) => c.title === title))
            title = `${baseTitle} ${n++}`;
        let id = `cc${now.toString(36)}`;
        let k = 2;
        while (locateChapter(draft, id))
            id = `cc${now.toString(36)}_${k++}`;
        const chapter = {
            id,
            volumeId: located.volume.id,
            title,
            content: loserContent,
            order: located.volume.chapters.reduce((m, c) => Math.max(m, c.order), -1) + 1,
            createdAt: now,
            updatedAt: now,
            rev: 1,
            hash: contentHash(loserContent),
        };
        if (typeof pc.loser.contentHtml === 'string' && pc.loser.contentHtml)
            chapter.contentHtml = pc.loser.contentHtml;
        located.volume.chapters.push(chapter);
        const data = pickChapter(chapter);
        copies.push({ chapter, data, hash: hashSyncData(data), conflictIndex: pc.conflictIndex });
        summary.upserts++;
    }
    if (structureTouched) {
        for (const book of draft.books) {
            book.volumes.sort((a, b) => a.order - b.order);
            for (const vol of book.volumes)
                vol.chapters.sort((a, b) => a.order - b.order);
        }
    }
    return { project: draft, summary, copies };
}
/**
 * 三方合并（纯函数）：根据本地项目、上次同步基线与本次拉取到的远端变更，
 * 计算合并后的项目、需要推送的记录与新的同步基线。不修改传入对象。
 */
export function reconcileSync(project, base, remote, now = Date.now(), opts = {}) {
    const calibrated = typeof opts.clockOffsetMs === 'number' && Number.isFinite(opts.clockOffsetMs);
    const offset = calibrated ? opts.clockOffsetMs : 0;
    const canonicalNow = now - offset;
    const baseSeq = base?.lastSeq ?? 0;
    const baseHashes = { ...(base?.hashes ?? {}) };
    const baseFieldHashes = {};
    if (base?.fieldHashes) {
        for (const [k, m] of Object.entries(base.fieldHashes)) {
            if (m && typeof m === 'object' && !Array.isArray(m))
                baseFieldHashes[k] = { ...m };
        }
    }
    const nextFieldHashes = {};
    for (const [k, m] of Object.entries(baseFieldHashes))
        nextFieldHashes[k] = { ...m };
    const localRecords = extractSyncRecords(project);
    const localMap = new Map(localRecords.map((r) => [r.key, r]));
    const remoteMap = new Map();
    let maxSeq = baseSeq;
    for (const r of remote) {
        if (!r || !r.itemId || !SYNC_COLLECTIONS.includes(r.collection))
            continue;
        const deleted = !!r.deleted;
        const hash = deleted ? DELETED : hashSyncData(r.data);
        remoteMap.set(syncKey(r.collection, r.itemId), {
            collection: r.collection,
            itemId: r.itemId,
            data: r.data,
            deleted,
            hash,
            seq: Number.isFinite(r.seq) ? r.seq : 0,
            clientUpdatedAt: typeof r.clientUpdatedAt === 'number' && Number.isFinite(r.clientUpdatedAt) ? r.clientUpdatedAt : undefined,
        });
        if (Number.isFinite(r.seq) && r.seq > maxSeq)
            maxSeq = r.seq;
    }
    /** 推送时写入的规范化编辑时间：设备时间减去时钟偏移（校准前保持原始时间）。 */
    const pushClientTime = (data) => {
        const t = timeOf(data);
        if (Number.isFinite(t))
            return calibrated ? t - offset : t;
        return calibrated ? canonicalNow : now;
    };
    /** 冲突新旧比较：提供时钟偏移时优先用服务端对齐的规范化时间，否则沿用数据内 updatedAt。 */
    const localWinsOver = (localData, rr) => {
        if (calibrated) {
            const ltRaw = timeOf(localData);
            const lt = Number.isFinite(ltRaw) ? ltRaw - offset : canonicalNow;
            const rt = rr.clientUpdatedAt != null && Number.isFinite(rr.clientUpdatedAt)
                ? rr.clientUpdatedAt
                : timeOf(rr.data);
            if (Number.isFinite(lt) && Number.isFinite(rt))
                return lt >= rt;
            return true;
        }
        const lt = timeOf(localData);
        const rt = timeOf(rr.data);
        if (Number.isFinite(lt) && Number.isFinite(rt))
            return lt >= rt;
        return true;
    };
    /**
     * 基于基线字段哈希做字段级三方合并：
     * 双方各自改动的字段都保留，只有同一字段双方改成不同值才算字段冲突（按较新的整条记录取值）。
     * 章节的 content / contentHtml 作为耦合整体处理，两者都改则返回 contentConflict 由调用方保留副本。
     * 返回 null 表示缺少基线字段哈希或数据形态不支持，回退到整条胜者逻辑。
     */
    const mergeConflictFields = (key, collection, local, rr) => {
        if (collection === 'setting')
            return null;
        const bf = baseFieldHashes[key];
        if (!bf)
            return null;
        const ld = asObj(local.data);
        const rd = asObj(rr.data);
        if (!Object.keys(ld).length || !Object.keys(rd).length)
            return null;
        const lf = fieldHashesOf(local.data);
        const rf = fieldHashesOf(rr.data);
        const winner = localWinsOver(local.data, rr) ? 'local' : 'remote';
        const winnerObj = winner === 'local' ? ld : rd;
        const has = (obj, f) => Object.prototype.hasOwnProperty.call(obj, f) && obj[f] !== undefined;
        const stateOf = (side, obj, f) => has(obj, f) ? side[f] : ABSENT;
        const merged = {};
        const conflictedFields = [];
        const fieldKeys = new Set([...Object.keys(bf), ...Object.keys(ld), ...Object.keys(rd)]);
        const mergeOne = (f) => {
            const bs = bf[f] ?? ABSENT;
            const ls = stateOf(lf, ld, f);
            const rs = stateOf(rf, rd, f);
            const lc = ls !== bs;
            const rc = rs !== bs;
            if (!lc && !rc) {
                if (has(ld, f))
                    merged[f] = ld[f];
                else if (has(rd, f))
                    merged[f] = rd[f];
                return;
            }
            if (lc && !rc) {
                if (has(ld, f))
                    merged[f] = ld[f];
                return;
            }
            if (!lc && rc) {
                if (has(rd, f))
                    merged[f] = rd[f];
                return;
            }
            if (ls === rs) {
                if (has(ld, f))
                    merged[f] = ld[f];
                return;
            }
            conflictedFields.push(f);
            if (has(winnerObj, f))
                merged[f] = winnerObj[f];
        };
        let contentConflict = false;
        if (collection === 'chapter') {
            const contentFields = ['content', 'contentHtml'];
            for (const f of fieldKeys) {
                if (f === 'content' || f === 'contentHtml' || f === 'updatedAt' || f === 'rev' || f === 'hash')
                    continue;
                mergeOne(f);
            }
            const sideChanged = (side, obj) => contentFields.some((f) => stateOf(side, obj, f) !== (bf[f] ?? ABSENT));
            const lc = sideChanged(lf, ld);
            const rc = sideChanged(rf, rd);
            let source = null;
            if (lc && rc) {
                const sameContent = stateOf(lf, ld, 'content') === stateOf(rf, rd, 'content');
                const sameHtml = stateOf(lf, ld, 'contentHtml') === stateOf(rf, rd, 'contentHtml');
                if (sameContent && sameHtml)
                    source = ld;
                else {
                    contentConflict = true;
                    source = winner === 'local' ? ld : rd;
                }
            }
            else if (lc)
                source = ld;
            else if (rc)
                source = rd;
            else
                source = ld;
            for (const f of contentFields) {
                if (has(source, f))
                    merged[f] = source[f];
            }
            if (contentConflict) {
                // 正文冲突已由较新一方胜出：整条元数据沿用胜者，避免把败者 rev / updatedAt 混进胜者章节
                const w = winner === 'local' ? ld : rd;
                if (typeof w.updatedAt === 'number')
                    merged.updatedAt = w.updatedAt;
                if (typeof w.rev === 'number')
                    merged.rev = w.rev;
                if (typeof w.hash === 'string')
                    merged.hash = w.hash;
                else if (typeof merged.content === 'string')
                    merged.hash = contentHash(merged.content);
            }
            else {
                const upd = [timeOf(ld), timeOf(rd)].filter((x) => Number.isFinite(x));
                if (upd.length)
                    merged.updatedAt = Math.max(...upd);
                if (typeof ld.rev === 'number' || typeof rd.rev === 'number') {
                    merged.rev = Math.max(typeof ld.rev === 'number' ? ld.rev : 0, typeof rd.rev === 'number' ? rd.rev : 0);
                }
                if (typeof source.hash === 'string')
                    merged.hash = source.hash;
                else if (typeof merged.content === 'string')
                    merged.hash = contentHash(merged.content);
            }
        }
        else {
            for (const f of fieldKeys) {
                if (f === 'updatedAt')
                    continue;
                mergeOne(f);
            }
            const upd = [timeOf(ld), timeOf(rd)].filter((x) => Number.isFinite(x));
            if (upd.length)
                merged.updatedAt = Math.max(...upd);
        }
        return { merged, conflictedFields, contentConflict, winner };
    };
    const hasBase = Object.keys(baseHashes).length > 0 || baseSeq > 0;
    const remoteHasData = Array.from(remoteMap.values()).some((r) => !r.deleted);
    // 从未同步过的示例项目：云端没有数据时什么都不做（不把示例书推上去）；云端有数据时直接采用云端。
    let adopted = false;
    let workingProject;
    if (!hasBase && isStarterProject(project)) {
        if (!remoteHasData) {
            return {
                project,
                changed: false,
                push: [],
                pushedUpserts: 0,
                pushedDeletes: 0,
                base: { lastSeq: Math.max(baseSeq, maxSeq), hashes: baseHashes, fieldHashes: nextFieldHashes },
                conflicts: [],
                applied: { upserts: 0, deletes: 0, skipped: 0 },
                adopted: false,
            };
        }
        adopted = true;
        localMap.clear();
        workingProject = emptyProjectData();
    }
    else {
        workingProject = project;
    }
    const keys = [];
    const seen = new Set();
    for (const k of localMap.keys()) {
        seen.add(k);
        keys.push(k);
    }
    for (const k of remoteMap.keys()) {
        if (!seen.has(k)) {
            seen.add(k);
            keys.push(k);
        }
    }
    for (const k of Object.keys(baseHashes)) {
        if (!seen.has(k)) {
            seen.add(k);
            keys.push(k);
        }
    }
    const applyOps = [];
    const push = [];
    const conflicts = [];
    const pendingCopies = [];
    const nextHashes = { ...baseHashes };
    const pushLocal = (key, rec) => {
        push.push({
            key,
            collection: rec.collection,
            itemId: rec.itemId,
            hash: rec.hash,
            data: rec.data,
            deleted: false,
            clientUpdatedAt: pushClientTime(rec.data),
        });
        nextHashes[key] = rec.hash;
        nextFieldHashes[key] = fieldHashesOf(rec.data);
    };
    const pushTombstone = (key, collection, itemId) => {
        push.push({
            key,
            collection,
            itemId,
            hash: DELETED,
            data: null,
            deleted: true,
            clientUpdatedAt: calibrated ? canonicalNow : now,
        });
        nextHashes[key] = DELETED;
        delete nextFieldHashes[key];
    };
    const applyRemote = (key, rr) => {
        applyOps.push({ collection: rr.collection, itemId: rr.itemId, deleted: rr.deleted, data: rr.data });
        nextHashes[key] = rr.deleted ? DELETED : rr.hash;
        if (rr.deleted)
            delete nextFieldHashes[key];
        else
            nextFieldHashes[key] = fieldHashesOf(rr.data);
    };
    for (const key of keys) {
        const { collection, itemId } = parseKey(key);
        const baseHash = baseHashes[key];
        const baseline = baseHash ?? ABSENT;
        const local = localMap.get(key);
        const rr = remoteMap.get(key);
        const localState = local ? local.hash : baseHash ? DELETED : ABSENT;
        const remoteState = rr ? (rr.deleted ? DELETED : rr.hash) : baseline;
        const localChanged = localState !== baseline;
        const remoteChanged = remoteState !== baseline;
        if (!localChanged && !remoteChanged) {
            // 迁移：旧基线没有字段哈希时，逐步补齐，后续冲突即可做字段级合并
            if (!nextFieldHashes[key] && local)
                nextFieldHashes[key] = fieldHashesOf(local.data);
            continue;
        }
        if (localChanged && !remoteChanged) {
            if (localState === DELETED)
                pushTombstone(key, collection, itemId);
            else if (local)
                pushLocal(key, local);
            continue;
        }
        if (!localChanged && remoteChanged && rr) {
            applyRemote(key, rr);
            continue;
        }
        // 两端都有改动
        if (localState === remoteState) {
            nextHashes[key] = localState;
            if (localState === DELETED)
                delete nextFieldHashes[key];
            else if (local)
                nextFieldHashes[key] = fieldHashesOf(local.data);
            continue;
        }
        if (localState === DELETED && remoteState !== DELETED && rr) {
            // 本地已删除、远端有编辑：编辑优先，恢复远端
            applyRemote(key, rr);
            conflicts.push({ key, collection, itemId, winner: 'remote', reason: 'local-deleted' });
            continue;
        }
        if (remoteState === DELETED && localState !== DELETED && local) {
            // 远端已删除、本地有编辑：保留本地并推回，覆盖远端删除
            pushLocal(key, local);
            conflicts.push({ key, collection, itemId, winner: 'local', reason: 'remote-deleted' });
            continue;
        }
        // 两端都修改且内容不同：优先字段级三方合并（各自改不同字段时都保留），同一字段冲突才按较新者取值
        const fm = local && rr ? mergeConflictFields(key, collection, local, rr) : null;
        if (fm) {
            const fields = collection === 'chapter' && fm.contentConflict
                ? Array.from(new Set([...fm.conflictedFields, 'content']))
                : fm.conflictedFields;
            if (fields.length || fm.contentConflict) {
                conflicts.push({ key, collection, itemId, winner: fm.winner, reason: 'both-changed', fields });
            }
            if (collection === 'chapter' && local && rr && fm.contentConflict) {
                pendingCopies.push({
                    loser: asObj(fm.winner === 'local' ? rr.data : local.data),
                    winnerChapterId: itemId,
                    conflictIndex: conflicts.length - 1,
                });
            }
            const mergedData = compact(fm.merged);
            const mergedHash = hashSyncData(mergedData);
            if (mergedHash === rr.hash) {
                // 合并结果与远端一致：直接应用远端
                applyRemote(key, rr);
            }
            else {
                // 合并结果与远端不同：把合并结果推回云端（若与本地相同则只推不写，否则同时应用到本地）
                if (mergedHash !== local.hash) {
                    applyOps.push({ collection, itemId, deleted: false, data: mergedData });
                }
                push.push({
                    key,
                    collection,
                    itemId,
                    hash: mergedHash,
                    data: mergedData,
                    deleted: false,
                    clientUpdatedAt: pushClientTime(mergedData),
                });
                nextHashes[key] = mergedHash;
                nextFieldHashes[key] = fieldHashesOf(mergedData);
            }
            continue;
        }
        if (collection === 'chapter' && local && rr) {
            const localWins = localWinsOver(local.data, rr);
            conflicts.push({ key, collection, itemId, winner: localWins ? 'local' : 'remote', reason: 'both-changed' });
            if (localWins) {
                pushLocal(key, local);
                pendingCopies.push({
                    loser: asObj(rr.data),
                    winnerChapterId: itemId,
                    conflictIndex: conflicts.length - 1,
                });
            }
            else {
                applyRemote(key, rr);
                pendingCopies.push({
                    loser: asObj(local.data),
                    winnerChapterId: itemId,
                    conflictIndex: conflicts.length - 1,
                });
            }
            continue;
        }
        const localWins = local && rr ? localWinsOver(local.data, rr) : true;
        if (local && localWins) {
            pushLocal(key, local);
            conflicts.push({ key, collection, itemId, winner: 'local', reason: 'both-changed' });
        }
        else if (rr) {
            applyRemote(key, rr);
            conflicts.push({ key, collection, itemId, winner: 'remote', reason: 'both-changed' });
        }
    }
    let merged = workingProject;
    let summary = { upserts: 0, deletes: 0, skipped: 0 };
    let copies = [];
    const needApply = adopted || applyOps.length > 0 || pendingCopies.length > 0;
    if (needApply) {
        const res = applyPlan(workingProject, applyOps, pendingCopies, now);
        merged = res.project;
        summary = res.summary;
        copies = res.copies;
    }
    for (const cp of copies) {
        const key = syncKey('chapter', cp.chapter.id);
        push.push({
            key,
            collection: 'chapter',
            itemId: cp.chapter.id,
            hash: cp.hash,
            data: cp.data,
            deleted: false,
            clientUpdatedAt: calibrated ? canonicalNow : now,
        });
        nextHashes[key] = cp.hash;
        nextFieldHashes[key] = fieldHashesOf(cp.data);
        const cf = conflicts[cp.conflictIndex];
        if (cf) {
            cf.copyId = cp.chapter.id;
            cf.copyTitle = cp.chapter.title;
        }
    }
    const changed = adopted || needApply;
    return {
        project: changed ? merged : project,
        changed,
        push,
        pushedUpserts: push.filter((p) => !p.deleted).length,
        pushedDeletes: push.filter((p) => p.deleted).length,
        base: { lastSeq: maxSeq, hashes: nextHashes, fieldHashes: nextFieldHashes },
        conflicts,
        applied: summary,
        adopted,
    };
}
//# sourceMappingURL=engine.js.map