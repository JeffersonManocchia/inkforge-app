import { countChineseWords } from '../document/blocks.js';
export class StatsTracker {
    s;
    constructor(startText, now = Date.now()) {
        const n = countChineseWords(startText);
        this.s = {
            startChars: n,
            lastChars: n,
            startedAt: now,
            lastInputAt: now,
            activeMs: 0,
            idleMs: 0,
            charsAdded: 0,
            charsDeleted: 0,
        };
    }
    /** 每次正文变化调用；空闲阈值默认 3 秒。 */
    update(text, now = Date.now(), idleThresholdMs = 3000) {
        const n = countChineseWords(text);
        const delta = n - this.s.lastChars;
        const gap = now - this.s.lastInputAt;
        if (gap > idleThresholdMs)
            this.s.idleMs += gap - idleThresholdMs;
        else
            this.s.activeMs += gap;
        if (delta > 0)
            this.s.charsAdded += delta;
        else if (delta < 0)
            this.s.charsDeleted += -delta;
        this.s.lastChars = n;
        this.s.lastInputAt = now;
    }
    snapshot(totalChars = 0, now = Date.now()) {
        const activeMin = Math.max(1 / 60, this.s.activeMs / 60000);
        return {
            sessionChars: Math.max(0, this.s.lastChars - this.s.startChars),
            totalChars,
            speed: Math.round(Math.max(0, this.s.charsAdded - this.s.charsDeleted) / activeMin),
            activeMs: this.s.activeMs,
            idleMs: this.s.idleMs,
            activeSince: this.s.startedAt,
        };
    }
    toSession(bookId, chapterId, now = Date.now()) {
        return {
            id: `s${now}`,
            bookId,
            chapterId,
            startedAt: this.s.startedAt,
            endedAt: now,
            charsAdded: this.s.charsAdded,
            charsDeleted: this.s.charsDeleted,
            activeMs: this.s.activeMs,
            idleMs: this.s.idleMs,
        };
    }
}
export function predictEarnings(chars, pricePerThousand) {
    return Math.round((chars / 1000) * pricePerThousand * 100) / 100;
}
//# sourceMappingURL=counter.js.map