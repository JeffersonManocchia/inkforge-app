/**
 * 模型列表发现（OpenAI 兼容 `GET {baseUrl}/models`）。
 * 纯函数：只推导地址、解析响应；网络请求在主进程。
 */
/** 由 Base URL 推导模型列表地址：保留路径前缀（/v1、/api/paas/v4 等）再拼 /models。 */
export declare function modelsEndpointFor(baseUrl: string): string | null;
/**
 * 解析 `/models` 响应。
 * - OpenAI 兼容：`{ object: 'list', data: [{ id }] }`
 * - Ollama 原生风格：`{ models: [{ name }] }`
 * - 也容忍直接返回字符串数组。
 * 无法识别的结构抛错（不静默当成空列表）。
 */
export declare function parseModelList(raw: unknown): string[];
/** 合并模型列表（保序去重、过滤空白与超长项），用于保存用户模型清单。 */
export declare function mergeModelIds(...lists: Array<readonly unknown[] | undefined | null>): string[];
export declare function modelFreeTag(providerId: string, modelId: string): string;
//# sourceMappingURL=models.d.ts.map