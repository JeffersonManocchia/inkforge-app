/** 码字统计：实时速度、时长、空闲时间、稿费预测。 */
import type { WritingSession, ID } from '../types.js';
export interface LiveStats {
    sessionChars: number;
    totalChars: number;
    speed: number;
    activeMs: number;
    idleMs: number;
    activeSince: number;
}
export interface StatsTrackerSnapshot {
    startChars: number;
    lastChars: number;
    startedAt: number;
    lastInputAt: number;
    activeMs: number;
    idleMs: number;
    charsAdded: number;
    charsDeleted: number;
}
export declare class StatsTracker {
    private s;
    constructor(startText: string, now?: number);
    /** 每次正文变化调用；空闲阈值默认 3 秒。 */
    update(text: string, now?: number, idleThresholdMs?: number): void;
    snapshot(totalChars?: number, now?: number): LiveStats;
    toSession(bookId: ID, chapterId: ID, now?: number): WritingSession;
}
export declare function predictEarnings(chars: number, pricePerThousand: number): number;
//# sourceMappingURL=counter.d.ts.map