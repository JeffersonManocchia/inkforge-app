/**
 * 云端同步引擎（桌面端 / 移动端共用，纯函数、无 I/O）。
 *
 * 思路：把整份 `ProjectData` 拆成「按条目」的同步记录（collection + itemId），
 * 每个记录带内容哈希；客户端本地保存上次同步后的基线哈希（base.hashes）与已拉取到的
 * 服务端变更序号（base.lastSeq）。每次同步：
 *
 *   1. 拉取服务端 seq > lastSeq 的记录变更（含墓碑 deleted=true）；
 *   2. `reconcileSync` 做三方合并：
 *      - 只有本地变 → 推送本地；
 *      - 只有远端变 → 应用到本地；
 *      - 两端都变且内容不同 → 冲突：章节按 updatedAt 较新者胜、败者另存为「（云端冲突副本）」新章节；
 *        其余实体优先 `updatedAt` 较新者，没有时间戳的集合保留本地并覆盖远端；
 *      - 删除与编辑冲突：编辑优先（远端编辑会恢复本地已删条目，本地编辑会覆盖远端删除）；
 *      - 从未同步过的示例项目遇到云端已有数据时，直接采用云端数据，不把示例书推到云端；
 *   3. 运行时把合并后的 `project` 写回 store，把 `push` 推送到服务端，成功后保存 `base`。
 *
 * 运行时保证幂等：若推送失败不保存新的 base，下次同步会重新按同样规则合并并重推。
 */
import type { ProjectData } from '../types.js';
import type { GeneratedName } from '../names/generator.js';
/** 同步集合（条目类型）。 */
export type SyncCollection = 'book' | 'volume' | 'chapter' | 'character' | 'relation' | 'outline' | 'storyNode' | 'inspiration' | 'version' | 'session' | 'favoriteName' | 'preset' | 'setting';
/** 应用顺序：父级在前（书籍 → 卷 → 章 → 其它），删除按相同顺序处理。 */
export declare const SYNC_COLLECTIONS: SyncCollection[];
/** 设置类单值记录（各自独立同步，避免一个字段的改动覆盖另一个字段）。 */
export type SyncSettingId = 'sensitiveWords' | 'pomodoro' | 'feeSettings' | 'chapterNumberStyle' | 'favoriteNamesOrder';
export declare const SYNC_SETTING_IDS: SyncSettingId[];
/** 本地抽取出的同步记录。 */
export interface SyncRecord {
    key: string;
    collection: SyncCollection;
    itemId: string;
    hash: string;
    data: unknown;
}
/** 从云端拉取的一条同步记录（服务端行）。 */
export interface RemoteSyncRecord {
    collection: SyncCollection;
    itemId: string;
    data: unknown;
    hash?: string;
    /** 墓碑：该条目已被删除。 */
    deleted: boolean;
    /**
     * 写入者记录的「规范化编辑时间」（毫秒）：本地设备时间减去该设备的时钟偏移（由服务端 updated_at 校准），
     * 用于冲突判定，避免两端系统时钟偏差直接影响胜负；旧数据可能是未校准的原始时间。
     */
    clientUpdatedAt?: number;
    /** 服务端单调递增的变更序号。 */
    seq: number;
}
/** 待推送到服务端的一条记录。 */
export interface SyncPushRecord {
    key: string;
    collection: SyncCollection;
    itemId: string;
    hash: string;
    data: unknown;
    deleted: boolean;
    clientUpdatedAt: number;
}
/** 同步基线：上次成功同步后的哈希表、字段级哈希与已拉取到的服务端序号。 */
export interface SyncBase {
    lastSeq: number;
    hashes: Record<string, string>;
    /** 每条记录的顶层字段哈希（字段名 → 哈希）；用于三方字段级合并，缺省时回退为整条胜者。 */
    fieldHashes?: Record<string, Record<string, string>>;
}
/** 一次合并中检测到的冲突及处理结果。 */
export interface SyncConflict {
    key: string;
    collection: SyncCollection;
    itemId: string;
    winner: 'local' | 'remote';
    reason: 'both-changed' | 'remote-deleted' | 'local-deleted';
    /** 发生冲突的字段名（字段级合并时记录；章节正文冲突含 content; 整条冲突不填）。 */
    fields?: string[];
    /** 章节冲突败者另存的新章节 id / 标题。 */
    copyId?: string;
    copyTitle?: string;
}
/** 三方合并可选参数。 */
export interface ReconcileOptions {
    /** 本机时钟偏移（毫秒）= 服务端时间 - 本机时间；提供后按规范化时间比较冲突新旧。 */
    clockOffsetMs?: number;
}
export interface SyncApplySummary {
    upserts: number;
    deletes: number;
    skipped: number;
}
export interface SyncReconcileResult {
    /** 合并后的项目（无变更时与传入的 project 是同一引用）。 */
    project: ProjectData;
    changed: boolean;
    /** 需要推送到服务端的记录（含墓碑、冲突副本章节）。 */
    push: SyncPushRecord[];
    pushedUpserts: number;
    pushedDeletes: number;
    /** 推送成功后应保存的新基线（lastSeq 取「基线 / 本次拉取到的最大 seq」较大值）。 */
    base: SyncBase;
    conflicts: SyncConflict[];
    applied: SyncApplySummary;
    /** 本次是否把本地示例项目替换成了云端数据。 */
    adopted: boolean;
}
export declare function createEmptySyncBase(): SyncBase;
export declare function syncKey(collection: SyncCollection, itemId: string): string;
/** 稳定序列化：对象键按字典序排序、跳过 undefined 字段，保证两端 / 不同 JS 引擎得到同一字符串。 */
export declare function stableStringify(value: unknown): string;
/** 同步记录内容哈希：FNV-1a（core contentHash）× 稳定序列化。 */
export declare function hashSyncData(data: unknown): string;
/** 收藏名字没有 id：用「分类 + 子分类 + 名字」派生稳定 itemId。 */
export declare function favoriteNameItemId(n: GeneratedName): string;
/**
 * 把整份项目拆成同步记录。
 * 不参与同步的字段：当前书 / 当前章 / 打开的标签（设备本地界面状态）、`lastCloudSyncAt`（本地同步元数据）、
 * 书籍封面本地路径 `coverPath`、敏感词来源 URL（仅桌面端使用）、内置排版预设、运行时大纲 children、AI 配置（本就不在 ProjectData 内）。
 */
export declare function extractSyncRecords(project: ProjectData): SyncRecord[];
/**
 * 是否为「未改动过的示例项目」：首启自动生成的《我的新书》（或空项目），
 * 没有任何自建内容与设置改动。用于避免第一次登录同步时把示例书推到云端 / 让新设备先用上云端数据。
 */
export declare function isStarterProject(project: ProjectData): boolean;
/**
 * 三方合并（纯函数）：根据本地项目、上次同步基线与本次拉取到的远端变更，
 * 计算合并后的项目、需要推送的记录与新的同步基线。不修改传入对象。
 */
export declare function reconcileSync(project: ProjectData, base: SyncBase | null | undefined, remote: RemoteSyncRecord[], now?: number, opts?: ReconcileOptions): SyncReconcileResult;
//# sourceMappingURL=engine.d.ts.map