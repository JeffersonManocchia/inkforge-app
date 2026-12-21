/**
 * 稿费预测：按千字单价、日更字数与月更天数估算当前/月度/完结稿费。
 * 纯函数，无副作用，桌面端与移动端共用。
 */
function round2(n) {
    return Math.round(n * 100) / 100;
}
export function forecastFee(input) {
    const price = Math.max(0, input.pricePerK || 0);
    const words = Math.max(0, input.words || 0);
    const daily = Math.max(0, input.dailyWords || 0);
    const days = Math.max(1, Math.round(input.daysPerMonth || 30));
    const target = Math.max(0, input.targetWords || 0);
    const remaining = target > words ? target - words : 0;
    const totalWords = target > 0 && target > words ? target : words;
    const daysToTarget = remaining > 0 && daily > 0 ? Math.ceil(remaining / daily) : 0;
    return {
        currentFee: round2((words / 1000) * price),
        dailyFee: round2((daily / 1000) * price),
        monthlyFee: round2(((daily * days) / 1000) * price),
        remainingWords: remaining,
        daysToTarget,
        monthsToTarget: daysToTarget > 0 ? Math.round((daysToTarget / 30) * 10) / 10 : 0,
        finalFee: round2((totalWords / 1000) * price),
    };
}
//# sourceMappingURL=forecast.js.map