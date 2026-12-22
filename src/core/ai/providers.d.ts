/**
 * M2-A（BYOK）内置 AI 服务商预设 + 动态服务商定义。
 * - 只放「展示信息 + 协议地址 + 额度查询能力」，不存任何密钥；
 *   密钥与请求都由桌面端主进程持有，渲染进程只拿到脱敏状态。
 * - 内置预设之外，用户可在应用内新增自定义 OpenAI 兼容服务（名称、Base URL、模型列表、Key），
 *   所有厂商的 Base URL / 模型列表 / 当前模型都可覆盖，见 AiProviderPublicState。
 */
export interface QuotaSpec {
    /** 是否支持用 API Key 直接查询余额（只读接口） */
    supported: boolean;
    /** 查询端点：以 / 开头表示相对 Base URL 所在站点的 origin；完整 URL 表示固定地址 */
    endpoint?: string;
    /** 余额主项名称（展示在列表里） */
    label: string;
    /** 用一句话说明能查到什么 / 为什么查不到 */
    note: string;
}
export interface AiProviderPreset {
    id: string;
    /** 全称 */
    name: string;
    /** 短名（列表/标签用） */
    short: string;
    /** OpenAI 兼容 Base URL 默认值；自定义厂商为空 */
    baseUrl: string;
    defaultModel: string;
    /** 控制台里可选的模型 ID，仅作输入建议，可手填 */
    models: string[];
    /** 是否需要 API Key（本机 Ollama 不需要） */
    requiresKey: boolean;
    /** 申请 / 管理 API Key 的控制台地址 */
    keyUrl?: string;
    /** 查看余额 / 免费额度的控制台地址 */
    consoleUrl?: string;
    /** 计费与 0 元档提示（以控制台现价为准） */
    freeNote: string;
    quota: QuotaSpec;
}
export declare const AI_PROVIDERS: AiProviderPreset[];
/**
 * 渲染进程可见的服务商状态（脱敏）。
 * 主进程合并「内置预设 + 用户覆盖 + 自定义服务」后返回，窗口据此动态渲染，不再写死厂商列表。
 */
export interface AiProviderPublicState {
    id: string;
    name: string;
    short: string;
    /** true = 内置预设；false = 用户在应用内添加的自定义服务 */
    builtin: boolean;
    requiresKey: boolean;
    /** 当前生效的 Base URL（自定义服务可能为空，需用户填写） */
    baseUrl: string;
    /** 预设默认 Base URL（自定义服务为空） */
    defaultBaseUrl: string;
    /** 用户是否覆盖了 Base URL */
    customBaseUrl: boolean;
    /** 当前选中的模型 */
    model: string;
    /** 预设默认模型（自定义服务为空） */
    defaultModel: string;
    /** 可选模型列表（去重：预设内置 + 用户添加 / 从 /models 拉取） */
    models: string[];
    /** 预设默认模型列表（自定义服务为空）；「恢复默认」时还原 */
    defaultModels: string[];
    keyUrl?: string;
    consoleUrl?: string;
    freeNote: string;
    quota: QuotaSpec;
    hasKey: boolean;
    keyMasked: string;
}
/** 用户自定义服务（OpenAI 兼容端点）的最小元数据，配置在桌面端主进程文件中。 */
export interface CustomProviderMeta {
    id: string;
    name: string;
    createdAt: number;
}
export declare const CUSTOM_PROVIDER_ID_PREFIX = "custom-";
export declare function isCustomProviderId(id: string): boolean;
/** 自定义服务的预设骨架：Base URL / 模型由用户在应用内填写，余额查询不支持。 */
export declare function customProviderBase(meta: Pick<CustomProviderMeta, 'id' | 'name'>): AiProviderPreset;
export declare function findAiProvider(id: string): AiProviderPreset | undefined;
//# sourceMappingURL=providers.d.ts.map