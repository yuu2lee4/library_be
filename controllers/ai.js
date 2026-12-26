import { PassThrough } from 'node:stream';
import { startOfDay } from 'date-fns';
import AiConversation from '../models/aiConversation.js';
import AiMessage from '../models/aiMessage.js';
import AiConfig, { getEffectiveAiConfig } from '../models/aiConfig.js';
import User from '../models/user.js';
import { Agent } from '../utils/ai/agent.js';
import { LLM } from '../utils/ai/llm.js';
import { createBookDbTool } from '../utils/ai/tools/bookDbTool.js';
import { createMyBorrowedBooksTool } from '../utils/ai/tools/myBorrowedBooksTool.js';
import { createWebSearchTool } from '../utils/ai/tools/webSearchTool.js';

const getUserId = ctx => ctx.session.user._id.toString();
const normalizeMessage = content => String(content || '').trim();
const escapeRegex = value => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const maskSecret = secret => {
    if (!secret) return '';
    if (secret.length <= 8) return '****';
    return `${secret.slice(0, 4)}****${secret.slice(-4)}`;
};

const getConversation = async (ctx, id) => {
    if (!id) return AiConversation.create({ userId: getUserId(ctx) });
    return AiConversation.findOne({ _id: id, userId: getUserId(ctx), status: 'active' }).exec();
};

const getRecentMessages = async conversationId => {
    const messages = await AiMessage.find({ conversationId, role: { $in: ['user', 'assistant'] } })
        .sort({ createdAt: -1 })
        .limit(5)
        .select('role content')
        .lean()
        .exec();
    return messages.toReversed();
};

const createConversationTitle = message => message.replace(/\s+/g, ' ').trim().slice(0, 24) || '新对话';

const fillMissingTitles = async conversations => {
    const untitled = conversations.filter(item => item.title === '新对话');
    if (untitled.length === 0) return conversations;

    const firstMessages = await AiMessage.aggregate([
        { $match: { conversationId: { $in: untitled.map(item => item._id) }, role: 'user' } },
        { $sort: { createdAt: 1 } },
        { $group: { _id: '$conversationId', content: { $first: '$content' } } }
    ]);

    const titleById = new Map(
        firstMessages.map(item => [item._id.toString(), createConversationTitle(item.content)])
    );

    const bulkOps = [];
    for (const conversation of untitled) {
        const title = titleById.get(conversation._id.toString());
        if (title) {
            conversation.title = title;
            bulkOps.push({
                updateOne: {
                    filter: { _id: conversation._id },
                    update: { $set: { title } }
                }
            });
        }
    }

    if (bulkOps.length > 0) {
        await AiConversation.bulkWrite(bulkOps);
    }

    return conversations;
};

export const publicConfig = async ctx => {
    const aiConfig = await getEffectiveAiConfig();
    ctx.body = {
        code: 0,
        data: {
            enabled: aiConfig.enabled,
            quickPrompts: aiConfig.quickPrompts
        }
    };
};

export const history = async ctx => {
    const conversations = await AiConversation.find({ userId: getUserId(ctx) })
        .sort({ lastMessageAt: -1 })
        .limit(50)
        .lean()
        .exec();
    ctx.body = { code: 0, data: await fillMissingTitles(conversations) };
};

export const messages = async ctx => {
    const conversation = await getConversation(ctx, ctx.params.id);
    if (!conversation) {
        ctx.status = 404;
        ctx.body = { code: 404, msg: '会话不存在' };
        return;
    }
    ctx.body = {
        code: 0,
        data: await AiMessage.find({ conversationId: conversation._id, role: { $in: ['user', 'assistant'] } })
            .sort({ createdAt: 1 })
            .lean()
            .exec()
    };
};

export const removeConversation = async ctx => {
    const conversation = await getConversation(ctx, ctx.params.id);
    if (!conversation) {
        ctx.status = 404;
        ctx.body = { code: 404, msg: '会话不存在或无权访问' };
        return;
    }

    await Promise.all([
        AiMessage.deleteMany({ conversationId: conversation._id }),
        AiConversation.deleteOne({ _id: conversation._id })
    ]);
    ctx.body = { code: 0, data: true };
};

export const chat = async ctx => {
    const aiConfig = await getEffectiveAiConfig();
    if (!aiConfig.enabled) {
        ctx.status = 403;
        ctx.body = { code: 403, msg: 'AI 图书助手当前已关闭' };
        return;
    }

    const { message: rawMessage, conversationId } = ctx.state.input.body;
    const message = normalizeMessage(rawMessage);
    const conversation = await getConversation(ctx, conversationId);
    if (!conversation) {
        ctx.status = 404;
        ctx.body = { code: 404, msg: '会话不存在或无权访问' };
        return;
    }

    const recentMessages = await getRecentMessages(conversation._id);
    if (conversation.title === '新对话') {
        conversation.title = createConversationTitle(message);
        await conversation.save();
    }
    await AiMessage.create({ conversationId: conversation._id, role: 'user', content: message });

    const stream = new PassThrough();
    const abortController = new AbortController();
    const onClose = () => {
        abortController.abort();
        if (!stream.destroyed) {
            stream.end();
        }
    };
    ctx.req.once('close', onClose);

    ctx.status = 200;
    ctx.type = 'text/event-stream';
    ctx.set({
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive'
    });
    ctx.body = stream;

    const send = (event, data) => {
        if (!stream.destroyed) {
            stream.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        }
    };
    send('conversation', { conversationId: conversation._id });

    (async () => {
        try {
            const agent = new Agent({
                llm: new LLM({
                    apiKey: aiConfig.apiKey,
                    baseURL: aiConfig.baseURL,
                    model: aiConfig.model,
                    temperature: aiConfig.temperature,
                    stream: aiConfig.stream,
                    timeoutMs: aiConfig.timeoutMs,
                    maxRetries: aiConfig.maxRetries
                }),
                systemPrompt: aiConfig.systemPrompt,
                tools: [
                    createBookDbTool(),
                    createMyBorrowedBooksTool({ userId: getUserId(ctx) }),
                    createWebSearchTool(aiConfig.webSearch)
                ],
                onEvent: send,
                onToolExecuted: async ({ toolName, toolArgs, toolResult }) => {
                    await AiMessage.create({
                        conversationId: conversation._id,
                        role: 'tool',
                        content: `调用工具：${toolName}`,
                        toolName,
                        toolArgs,
                        toolResult
                    });
                },
                signal: abortController.signal
            });
            const answer = await agent.run(message, recentMessages);
            await AiMessage.create({ conversationId: conversation._id, role: 'assistant', content: normalizeMessage(answer) });
            await AiConversation.updateOne({ _id: conversation._id }, { lastMessageAt: new Date() });
            send('done', { conversationId: conversation._id });
        }
        catch (error) {
            if (!abortController.signal.aborted) {
                send('error', { message: error.message });
            }
        }
        finally {
            ctx.req.off('close', onClose);
            if (!stream.destroyed) {
                stream.end();
            }
        }
    })();
};

export const adminOverview = async ctx => {
    const todayStart = startOfDay(new Date());
    const [totalConversations, totalMessages, todayMessages, toolUsageAgg] = await Promise.all([
        AiConversation.countDocuments(),
        AiMessage.countDocuments({ role: { $in: ['user', 'assistant'] } }),
        AiMessage.countDocuments({ role: 'user', createdAt: { $gte: todayStart } }),
        AiMessage.aggregate([
            { $match: { role: 'tool', toolName: { $exists: true, $ne: null } } },
            { $group: { _id: '$toolName', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $project: { _id: 0, tool: '$_id', count: 1 } }
        ])
    ]);

    ctx.body = {
        code: 0,
        data: {
            totalConversations,
            totalMessages,
            todayMessages,
            toolUsage: toolUsageAgg
        }
    };
};

export const adminConversations = async ctx => {
    const page = Math.max(1, Number(ctx.query.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(ctx.query.pageSize) || 10));
    const keyword = normalizeMessage(ctx.query.keyword);

    const filter = {};
    if (keyword) {
        const regex = new RegExp(escapeRegex(keyword), 'i');
        const matchedUsers = await User.find({ name: regex }).select('_id').lean().exec();
        const userIds = matchedUsers.map(item => item._id);
        filter.$or = [
            { title: regex },
            ...(userIds.length ? [{ userId: { $in: userIds } }] : [])
        ];
    }

    const [total, conversations] = await Promise.all([
        AiConversation.countDocuments(filter),
        AiConversation.find(filter)
            .sort({ lastMessageAt: -1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize)
            .populate('userId', 'name role')
            .lean()
            .exec()
    ]);

    const conversationIds = conversations.map(item => item._id);
    const msgCounts = conversationIds.length
        ? await AiMessage.aggregate([
            { $match: { conversationId: { $in: conversationIds } } },
            {
                $group: {
                    _id: '$conversationId',
                    messageCount: {
                        $sum: { $cond: [{ $in: ['$role', ['user', 'assistant']] }, 1, 0] }
                    },
                    toolCallCount: {
                        $sum: { $cond: [{ $eq: ['$role', 'tool'] }, 1, 0] }
                    }
                }
            }
        ])
        : [];

    const countMap = new Map(msgCounts.map(item => [item._id.toString(), item]));
    const results = conversations.map(item => {
        const counts = countMap.get(item._id.toString()) || { messageCount: 0, toolCallCount: 0 };
        return {
            _id: item._id,
            title: item.title,
            status: item.status,
            userName: item.userId?.name || '未知用户',
            messageCount: counts.messageCount,
            toolCallCount: counts.toolCallCount,
            lastMessageAt: item.lastMessageAt,
            createdAt: item.createdAt
        };
    });

    ctx.body = {
        code: 0,
        data: {
            results,
            total,
            page,
            pageSize
        }
    };
};

export const adminConversationMessages = async ctx => {
    const conversation = await AiConversation.findById(ctx.params.id)
        .populate('userId', 'name')
        .lean()
        .exec();
    if (!conversation) {
        ctx.status = 404;
        ctx.body = { code: 404, msg: '会话不存在' };
        return;
    }

    const list = await AiMessage.find({ conversationId: conversation._id })
        .sort({ createdAt: 1 })
        .lean()
        .exec();

    ctx.body = {
        code: 0,
        data: {
            conversation: {
                _id: conversation._id,
                title: conversation.title,
                userName: conversation.userId?.name || '未知用户',
                lastMessageAt: conversation.lastMessageAt
            },
            messages: list
        }
    };
};

export const adminRemoveConversation = async ctx => {
    const conversation = await AiConversation.findById(ctx.params.id).lean().exec();
    if (!conversation) {
        ctx.status = 404;
        ctx.body = { code: 404, msg: '会话不存在' };
        return;
    }

    await Promise.all([
        AiMessage.deleteMany({ conversationId: conversation._id }),
        AiConversation.deleteOne({ _id: conversation._id })
    ]);
    ctx.body = { code: 0, data: true };
};

export const adminGetConfig = async ctx => {
    const aiConfig = await getEffectiveAiConfig();
    ctx.body = {
        code: 0,
        data: {
            enabled: aiConfig.enabled,
            baseURL: aiConfig.baseURL,
            apiKeyMasked: maskSecret(aiConfig.apiKey),
            hasApiKey: Boolean(aiConfig.apiKey),
            model: aiConfig.model,
            temperature: aiConfig.temperature,
            stream: aiConfig.stream,
            timeoutMs: aiConfig.timeoutMs,
            maxRetries: aiConfig.maxRetries,
            systemPrompt: aiConfig.systemPrompt,
            quickPrompts: aiConfig.quickPrompts,
            webSearch: {
                enabled: aiConfig.webSearch.enabled,
                url: aiConfig.webSearch.url,
                apiKeyMasked: maskSecret(aiConfig.webSearch.apiKey),
                hasApiKey: Boolean(aiConfig.webSearch.apiKey),
                timeoutMs: aiConfig.webSearch.timeoutMs,
                maxResults: aiConfig.webSearch.maxResults
            }
        }
    };
};

export const adminUpdateConfig = async ctx => {
    const body = ctx.request.body || {};
    const existing = await AiConfig.findOne({ key: 'default' }).lean().exec();

    const nextQuickPrompts = Array.isArray(body.quickPrompts)
        ? body.quickPrompts.map(item => normalizeMessage(item)).filter(Boolean).slice(0, 8)
        : undefined;

    const updateDoc = {
        enabled: body.enabled ?? existing?.enabled ?? true,
        baseURL: normalizeMessage(body.baseURL ?? existing?.baseURL ?? ''),
        model: normalizeMessage(body.model ?? existing?.model ?? ''),
        temperature: Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : (existing?.temperature ?? 0),
        stream: body.stream ?? existing?.stream ?? true,
        timeoutMs: Number(body.timeoutMs) > 0 ? Number(body.timeoutMs) : (existing?.timeoutMs ?? 30000),
        maxRetries: Number.isFinite(Number(body.maxRetries)) ? Number(body.maxRetries) : (existing?.maxRetries ?? 2),
        systemPrompt: normalizeMessage(body.systemPrompt ?? existing?.systemPrompt ?? ''),
        ...(nextQuickPrompts ? { quickPrompts: nextQuickPrompts } : {}),
        webSearch: {
            enabled: body.webSearch?.enabled ?? existing?.webSearch?.enabled ?? false,
            url: normalizeMessage(body.webSearch?.url ?? existing?.webSearch?.url ?? ''),
            timeoutMs: Number(body.webSearch?.timeoutMs) > 0
                ? Number(body.webSearch.timeoutMs)
                : (existing?.webSearch?.timeoutMs ?? 8000),
            maxResults: Number(body.webSearch?.maxResults) > 0
                ? Number(body.webSearch.maxResults)
                : (existing?.webSearch?.maxResults ?? 5),
            apiKey: normalizeMessage(body.webSearch?.apiKey) || existing?.webSearch?.apiKey || ''
        }
    };

    const incomingApiKey = normalizeMessage(body.apiKey);
    if (incomingApiKey) {
        updateDoc.apiKey = incomingApiKey;
    }
    else if (existing?.apiKey) {
        updateDoc.apiKey = existing.apiKey;
    }

    await AiConfig.findOneAndUpdate(
        { key: 'default' },
        { $set: updateDoc },
        { upsert: true, new: true }
    );

    ctx.body = { code: 0, data: true };
};

export const adminTestConnection = async ctx => {
    const target = ctx.request.body?.target || 'llm';
    const aiConfig = await getEffectiveAiConfig();
    const startedAt = Date.now();

    try {
        if (target === 'webSearch') {
            if (!aiConfig.webSearch.url) {
                throw new Error('请先配置联网搜索 URL');
            }
            if (!aiConfig.webSearch.apiKey) {
                throw new Error('请先配置联网搜索 API Key');
            }
            const tool = createWebSearchTool({ ...aiConfig.webSearch, enabled: true });
            const results = await tool.execute({ query: '三体 刘慈欣' });
            ctx.body = {
                code: 0,
                data: {
                    ok: true,
                    latencyMs: Date.now() - startedAt,
                    message: `联网搜索连通正常，返回 ${results.length} 条结果`
                }
            };
            return;
        }

        if (!aiConfig.apiKey) {
            throw new Error('请先配置模型 API Key');
        }
        if (!aiConfig.model) {
            throw new Error('请先配置模型名称（model）');
        }

        const llm = new LLM({
            apiKey: aiConfig.apiKey,
            baseURL: aiConfig.baseURL,
            model: aiConfig.model,
            temperature: 0,
            stream: false,
            timeoutMs: Math.min(aiConfig.timeoutMs || 15000, 15000),
            maxRetries: 0
        });
        const response = await llm.chat({
            messages: [{ role: 'user', content: '请回复OK' }]
        });
        ctx.body = {
            code: 0,
            data: {
                ok: true,
                latencyMs: Date.now() - startedAt,
                message: `模型 ${aiConfig.model} 连通正常（返回：${(response.content || '').slice(0, 40)}）`
            }
        };
    }
    catch (error) {
        ctx.body = {
            code: 0,
            data: {
                ok: false,
                latencyMs: Date.now() - startedAt,
                message: error.message || '连接测试失败'
            }
        };
    }
};
