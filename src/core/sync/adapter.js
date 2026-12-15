import { contentHash } from '../document/blocks.js';
/** 默认合并策略：rev 高者胜；rev 相同但 hash 不同则保留本地并产出冲突副本。 */
export function defaultMerge(local, remote) {
    if (remote.rev > local.rev) {
        return { content: remote.content, strategy: 'remote' };
    }
    if (remote.rev === local.rev && remote.hash !== contentHash(local.content)) {
        return {
            content: local.content,
            strategy: 'conflict',
            conflictCopy: remote.content,
        };
    }
    return { content: local.content, strategy: 'local' };
}
/** 本地适配器：完全离线，数据落 localStorage / 文件，供 PoC 前与离线模式使用。 */
export class LocalSyncAdapter {
    kind = 'local';
    prefix = 'inkforge:local:';
    async signIn() {
        return { id: 'local-user', name: '本地用户' };
    }
    async signOut() {
        /* noop */
    }
    async currentUser() {
        return { id: 'local-user', name: '本地用户' };
    }
    async pullBooks() {
        return [];
    }
    async pushBook() {
        return { ok: true };
    }
    async pullChapter() {
        return null;
    }
    async pushChapter() {
        return { ok: true };
    }
    merge(local, remote) {
        return defaultMerge(local, remote);
    }
}
//# sourceMappingURL=adapter.js.map