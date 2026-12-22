/**
 * OpenAI 兼容 Chat Completions 的纯函数：地址推导、响应解析、错误翻译。
 * 实际网络请求在主进程（electron/ai.ts），渲染进程只拿文本结果。
 */
export type ChatRole = 'system' | 'user' | 'assistant';
export interface ChatMessage {
    role: ChatRole;
    content: string;
}
export interface ChatUsage {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
}
export interface ParsedChatResponse {
    content: string;
    finishReason: string;
    model: string;
    usage: ChatUsage;
}
/** 由 Base URL 推导 Chat Completions 地址：保留路径前缀（/v1、/api/paas/v4 等）再拼 /chat/completions。 */
export declare function chatEndpointFor(baseUrl: string): string | null;
/** 解析 /chat/completions 响应；兼容 content 为字符串或分段数组、choices[0].text。 */
export declare function parseChatCompletion(raw: unknown): ParsedChatResponse;
/** 从各类错误响应中尽量抽出厂商原始报错文字。 */
export declare function extractAiErrorMessage(raw: unknown): string;
/**
 * 部分模型默认开启「深度思考 / 推理」，会在正文之前消耗大量 reasoning tokens：
 * 输出额度较小时正文为空或极度变慢。智谱 GLM-4.5 及以上（含 GLM-4.7-Flash / GLM-5 系列）
 * 支持在请求体里用 thinking:{type:'disabled'} 关闭思考，返回真正的答案。
 */
export declare function shouldDisableThinking(providerId: string, model: string): boolean;
/**
 * 免费模型通道拥堵（429 / 1305）时的同厂商备用模型：
 * 仅当主模型确认是该厂商的免费拥堵型号时给出，避免把付费模型卷进来。
 */
export declare function congestionFallbackModel(providerId: string, model: string): string | null;
/** 把 Chat Completions 的 HTTP 错误翻译成可操作的中文提示，并附厂商原文。 */
export declare function explainChatError(status: number, raw: unknown): string;
//# sourceMappingURL=chat.d.ts.map