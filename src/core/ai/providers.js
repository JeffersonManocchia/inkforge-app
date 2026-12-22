/**
 * M2-A（BYOK）内置 AI 服务商预设 + 动态服务商定义。
 * - 只放「展示信息 + 协议地址 + 额度查询能力」，不存任何密钥；
 *   密钥与请求都由桌面端主进程持有，渲染进程只拿到脱敏状态。
 * - 内置预设之外，用户可在应用内新增自定义 OpenAI 兼容服务（名称、Base URL、模型列表、Key），
 *   所有厂商的 Base URL / 模型列表 / 当前模型都可覆盖，见 AiProviderPublicState。
 */
export const AI_PROVIDERS = [
    {
        id: 'zhipu',
        name: '智谱 GLM',
        short: '智谱',
        baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
        defaultModel: 'glm-4-flash',
        models: ['glm-4-flash', 'glm-4.7-flash'],
        requiresKey: true,
        keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
        consoleUrl: 'https://open.bigmodel.cn/',
        freeNote: 'GLM-4-Flash / GLM-4.7-Flash 等 Flash 档长期免费（有并发与限速）；新用户另赠体验额度，资源包在控制台「财务中心」查看。',
        quota: {
            supported: false,
            label: '仅控制台查看',
            note: '智谱开放平台暂无公开的个人余额查询 API；免费档不扣费，赠送 token / 资源包请到控制台「财务中心」查看。',
        },
    },
    {
        id: 'hunyuan',
        name: '腾讯混元 Hunyuan',
        short: '混元',
        baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1',
        defaultModel: 'hunyuan-turbos-latest',
        models: ['hunyuan-turbos-latest', 'hunyuan-t1-latest', 'hunyuan-lite', 'hunyuan-vision-latest'],
        requiresKey: true,
        keyUrl: 'https://console.cloud.tencent.com/hunyuan/api-key',
        consoleUrl: 'https://console.cloud.tencent.com/hunyuan',
        freeNote: 'hunyuan-lite 长期免费；hunyuan-turbos / t1 每月赠送免费额度（以混元控制台为准）。API Key 在混元控制台「API 密钥」页新建，形如 sk-…；注意不要填成腾讯云 CAM 的 SecretId / SecretKey。',
        quota: {
            supported: false,
            label: '仅控制台查看',
            note: '混元没有 API Key 级别的余额查询接口；免费额度与资源包请在混元控制台（或迁移后的 TokenHub 控制台）查看。',
        },
    },
    {
        id: 'siliconflow',
        name: '硅基流动 SiliconFlow',
        short: '硅基流动',
        baseUrl: 'https://api.siliconflow.cn/v1',
        defaultModel: 'THUDM/GLM-4-9B-0414',
        models: ['THUDM/GLM-4-9B-0414', 'THUDM/GLM-Z1-9B-0414', 'Qwen/Qwen2.5-7B-Instruct'],
        requiresKey: true,
        keyUrl: 'https://cloud.siliconflow.cn/account/ak',
        consoleUrl: 'https://cloud.siliconflow.cn/',
        freeNote: '实名后可用部分 0 元小模型（以价格页标「免费」的模型为准）；新用户另赠代金券，限速固定、超限返回 429。',
        quota: {
            supported: true,
            endpoint: '/v1/user/info',
            label: '账户总余额（含赠金）',
            note: '通过 GET /v1/user/info 读取总余额、充值余额与可用余额（人民币）。',
        },
    },
    {
        id: 'deepseek',
        name: 'DeepSeek',
        short: 'DeepSeek',
        baseUrl: 'https://api.deepseek.com',
        defaultModel: 'deepseek-flash',
        models: ['deepseek-flash', 'deepseek-v4-pro'],
        requiresKey: true,
        keyUrl: 'https://platform.deepseek.com/api_keys',
        consoleUrl: 'https://platform.deepseek.com/usage',
        freeNote: '新注册赠送一次性体验金（约 30 天有效，以控制台为准）；之后按量计费，空闲时段半价，单人每月约 ¥0.3–3。',
        quota: {
            supported: true,
            endpoint: '/user/balance',
            label: '账户总余额（赠金 + 充值）',
            note: '通过 GET /user/balance 读取总余额、赠金余额与充值余额。',
        },
    },
    {
        id: 'bailian',
        name: '阿里云百炼（通义千问）',
        short: '百炼',
        baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        defaultModel: 'qwen-plus',
        models: ['qwen-plus', 'qwen-flash', 'qwen-max'],
        requiresKey: true,
        keyUrl: 'https://bailian.console.aliyun.com/',
        consoleUrl: 'https://bailian.console.aliyun.com/cn-beijing/costing-balance/free-quota',
        freeNote: '新用户每个模型各送 100 万 tokens 免费额度（合计约 7000 万，90 天有效，以开通页为准）。',
        quota: {
            supported: false,
            label: '仅控制台查看',
            note: '百炼没有 API Key 级别的余额查询端点；免费额度按模型在控制台「模型用量 / 免费额度」页查看（需阿里云账号，不是这枚 API Key）。',
        },
    },
    {
        id: 'kimi',
        name: 'Kimi（月之暗面）',
        short: 'Kimi',
        baseUrl: 'https://api.moonshot.cn/v1',
        defaultModel: 'kimi-k2.6',
        models: ['kimi-k2.6'],
        requiresKey: true,
        keyUrl: 'https://platform.moonshot.cn/console/api-keys',
        consoleUrl: 'https://platform.moonshot.cn/',
        freeNote: '个人认证后赠送体验额度；按量计费，余额 ≤ 0 时无法继续调用。',
        quota: {
            supported: true,
            endpoint: '/v1/users/me/balance',
            label: '可用余额（现金 + 代金券）',
            note: '通过 GET /v1/users/me/balance 读取可用余额、代金券余额与现金余额。',
        },
    },
    {
        id: 'openrouter',
        name: 'OpenRouter',
        short: 'OpenRouter',
        baseUrl: 'https://openrouter.ai/api/v1',
        defaultModel: 'openrouter/auto',
        models: ['openrouter/auto'],
        requiresKey: true,
        keyUrl: 'https://openrouter.ai/settings/keys',
        consoleUrl: 'https://openrouter.ai/settings/credits',
        freeNote: '聚合多家模型，部分 :free 模型有免费层（有每日次数限制）；账户以美元授信额度计费，国内访问可能需要代理。',
        quota: {
            supported: true,
            endpoint: 'https://openrouter.ai/api/v1/credits',
            label: '剩余授信（美元）',
            note: '通过 GET /api/v1/credits 读取已购额度与已用额度，剩余 = 总额 − 已用（美元）。',
        },
    },
    {
        id: 'ollama',
        name: '本机 Ollama',
        short: 'Ollama',
        baseUrl: 'http://127.0.0.1:11434/v1',
        defaultModel: 'qwen3:8b',
        models: ['qwen3:8b', 'qwen3:4b'],
        requiresKey: false,
        consoleUrl: 'https://ollama.com/',
        freeNote: '本地推理，无 API 费用、无额度概念；需要本机已启动 Ollama 并拉取对应模型。',
        quota: {
            supported: false,
            label: '本地模型·无额度',
            note: '本地模型不产生平台费用，也没有余额可查。',
        },
    },
];
export const CUSTOM_PROVIDER_ID_PREFIX = 'custom-';
export function isCustomProviderId(id) {
    return id.startsWith(CUSTOM_PROVIDER_ID_PREFIX);
}
/** 自定义服务的预设骨架：Base URL / 模型由用户在应用内填写，余额查询不支持。 */
export function customProviderBase(meta) {
    const name = meta.name.trim() || '自定义服务';
    return {
        id: meta.id,
        name,
        short: name.length > 10 ? `${name.slice(0, 10)}…` : name,
        baseUrl: '',
        defaultModel: '',
        models: [],
        requiresKey: true,
        freeNote: '自定义 OpenAI 兼容服务（chat/completions + Bearer 鉴权）：名称、Base URL、API Key 与模型都由你在本机配置；模型列表可从该端点的 /models 接口拉取，也可手动添加。',
        quota: {
            supported: false,
            label: '自定义服务·不支持查询',
            note: '自定义端点没有统一的余额查询接口。若使用的是 DeepSeek / 硅基流动 / Kimi / OpenRouter 官方地址，建议直接选对应内置预设才能查余额。',
        },
    };
}
export function findAiProvider(id) {
    return AI_PROVIDERS.find((p) => p.id === id);
}
//# sourceMappingURL=providers.js.map