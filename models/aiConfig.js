import mongoose from 'mongoose';
import config from 'config';

const { Schema } = mongoose;

export const DEFAULT_SYSTEM_PROMPT = `你是图书管理系统的 AI 助手，只能回答书籍、作者、ISBN、馆藏、借阅和图书公开资料相关问题。
非书籍问题必须拒绝回答。
涉及当前馆藏或当前用户借阅信息时必须调用对应工具，不能猜测。
需要实时公开资料时调用 web_search。
不得请求、展示或推测密码、session、其他用户信息。
每次只能选择一个动作。`;

export const DEFAULT_QUICK_PROMPTS = [
    '馆藏有哪些前端相关的书？',
    '查一下我当前借了哪些书',
    '推荐一本适合入门的计算机经典书'
];

const AiConfigSchema = new Schema({
    key: {
        type: String,
        unique: true,
        default: 'default'
    },
    enabled: {
        type: Boolean,
        default: true
    },
    baseURL: String,
    apiKey: String,
    model: String,
    temperature: Number,
    stream: Boolean,
    timeoutMs: Number,
    maxRetries: Number,
    systemPrompt: String,
    quickPrompts: [String],
    webSearch: {
        enabled: Boolean,
        url: String,
        apiKey: String,
        timeoutMs: Number,
        freshness: String,
        summary: Boolean,
        maxResults: Number
    }
}, { timestamps: true });

const AiConfig = mongoose.model('AiConfig', AiConfigSchema);

export const getEffectiveAiConfig = async () => {
    const fileConfig = config.get('ai');
    const saved = await AiConfig.findOne({ key: 'default' }).lean().exec();

    const webSearchFile = fileConfig.webSearch || {};
    const webSearchSaved = saved?.webSearch || {};

    return {
        enabled: saved?.enabled ?? true,
        baseURL: saved?.baseURL ?? fileConfig.baseURL ?? '',
        apiKey: saved?.apiKey || process.env.AI_API_KEY || fileConfig.apiKey || '',
        model: saved?.model ?? fileConfig.model ?? '',
        temperature: saved?.temperature ?? fileConfig.temperature ?? 0,
        stream: saved?.stream ?? fileConfig.stream ?? true,
        timeoutMs: saved?.timeoutMs ?? fileConfig.timeoutMs ?? 30000,
        maxRetries: saved?.maxRetries ?? fileConfig.maxRetries ?? 2,
        systemPrompt: saved?.systemPrompt || DEFAULT_SYSTEM_PROMPT,
        quickPrompts: Array.isArray(saved?.quickPrompts) && saved.quickPrompts.length > 0
            ? saved.quickPrompts
            : DEFAULT_QUICK_PROMPTS,
        webSearch: {
            enabled: webSearchSaved.enabled ?? webSearchFile.enabled ?? false,
            url: webSearchSaved.url ?? webSearchFile.url ?? 'https://api.bochaai.com/v1/web-search',
            apiKey: webSearchSaved.apiKey || process.env.BOCHA_API_KEY || webSearchFile.apiKey || '',
            timeoutMs: webSearchSaved.timeoutMs ?? webSearchFile.timeoutMs ?? 8000,
            freshness: webSearchSaved.freshness ?? webSearchFile.freshness ?? 'noLimit',
            summary: webSearchSaved.summary ?? webSearchFile.summary ?? true,
            maxResults: webSearchSaved.maxResults ?? webSearchFile.maxResults ?? 5
        }
    };
};

export default AiConfig;
