import { z } from 'zod';
import {
    bookIdParams,
    bookIdsQuery,
    bookListQuery,
    bookSaveBody,
    bookSearchQuery,
    isbnParams
} from '../validate/book.schema.js';
import {
    borrowSchema,
    getPinSchema,
    ldapLoginSchema,
    loginSchema,
    registerSchema,
    resetPasswordSchema,
    returnSchema
} from '../validate/user.schema.js';
import {
    tagIdParams,
    tagIdsQuery,
    tagListQuery,
    tagSaveBody,
    tagSearchQuery
} from '../validate/tag.schema.js';
import { chatBody, conversationIdParams } from '../validate/ai.schema.js';
import { wereadGatewayBody } from '../validate/weread.schema.js';

const toOpenApiSchema = schema => {
    const jsonSchema = z.toJSONSchema(schema, {
        io: 'input',
        unrepresentable: 'any'
    });
    delete jsonSchema.$schema;
    return jsonSchema;
};

const toParameters = (schema, location) => {
    if (!schema) return [];
    const jsonSchema = toOpenApiSchema(schema);
    const requiredSet = new Set(jsonSchema.required || []);
    const properties = jsonSchema.properties || {};

    return Object.entries(properties).map(([name, propSchema]) => ({
        name,
        in: location,
        required: location === 'path' ? true : requiredSet.has(name),
        schema: propSchema
    }));
};

const ROUTES = [
    // 用户模块
    {
        method: 'post',
        path: '/user/register',
        tag: '用户模块',
        summary: '用户注册',
        body: registerSchema,
        responses: { 200: { description: '注册成功并返回用户信息' }, 400: { description: '参数或验证码错误' } }
    },
    {
        method: 'post',
        path: '/user/resetPassword',
        tag: '用户模块',
        summary: '重置密码',
        body: resetPasswordSchema,
        responses: { 200: { description: '密码重置结果' }, 400: { description: '参数或验证码错误' } }
    },
    {
        method: 'post',
        path: '/user/login',
        tag: '用户模块',
        summary: '用户登录',
        body: loginSchema,
        responses: { 200: { description: '登录结果' } }
    },
    {
        method: 'post',
        path: '/user/ldapLogin',
        tag: '用户模块',
        summary: 'LDAP 登录',
        body: ldapLoginSchema,
        responses: { 200: { description: 'LDAP 登录结果' } }
    },
    {
        method: 'post',
        path: '/user/getPin',
        tag: '用户模块',
        summary: '获取邮箱验证码',
        body: getPinSchema,
        responses: { 200: { description: '验证码发送结果' } }
    },
    {
        method: 'post',
        path: '/user/borrow',
        tag: '用户模块',
        summary: '借阅书籍',
        auth: true,
        body: borrowSchema,
        responses: { 200: { description: '借阅结果与书籍编号' } }
    },
    {
        method: 'post',
        path: '/user/return',
        tag: '用户模块',
        summary: '归还书籍',
        auth: true,
        body: returnSchema,
        responses: { 200: { description: '归还结果' } }
    },
    {
        method: 'get',
        path: '/user',
        tag: '用户模块',
        summary: '获取当前用户',
        auth: true,
        responses: { 200: { description: '当前登录用户信息' } }
    },
    {
        method: 'get',
        path: '/user/logout',
        tag: '用户模块',
        summary: '用户退出',
        responses: { 200: { description: '退出结果' } }
    },

    // 书籍模块
    {
        method: 'get',
        path: '/book',
        tag: '书籍模块',
        summary: '获取书籍列表',
        query: bookListQuery,
        responses: { 200: { description: '书籍列表' } }
    },
    {
        method: 'get',
        path: '/book/isbn/{isbn}',
        tag: '书籍模块',
        summary: '根据 ISBN 获取书籍信息',
        params: isbnParams,
        responses: { 200: { description: '书籍信息' } }
    },
    {
        method: 'get',
        path: '/book/search',
        tag: '书籍模块',
        summary: '分页搜索书籍',
        query: bookSearchQuery,
        responses: { 200: { description: '分页书籍列表' } }
    },
    {
        method: 'get',
        path: '/book/getBorrowedBooks',
        tag: '书籍模块',
        summary: '获取借出书籍列表',
        auth: true,
        query: bookSearchQuery,
        responses: { 200: { description: '借出书籍列表' } }
    },
    {
        method: 'get',
        path: '/book/export',
        tag: '书籍模块',
        summary: '导出借阅记录 Excel',
        auth: true,
        query: bookListQuery,
        responses: { 200: { description: '导出文件下载地址' } }
    },
    {
        method: 'get',
        path: '/book/{id}',
        tag: '书籍模块',
        summary: '获取单本书籍',
        params: bookIdParams,
        responses: { 200: { description: '书籍详情' } }
    },
    {
        method: 'post',
        path: '/book',
        tag: '书籍模块',
        summary: '新增或更新书籍',
        auth: true,
        body: bookSaveBody,
        responses: { 200: { description: '保存结果' } }
    },
    {
        method: 'delete',
        path: '/book/{id}',
        tag: '书籍模块',
        summary: '删除单本书籍',
        auth: true,
        params: bookIdParams,
        responses: { 200: { description: '删除结果' } }
    },
    {
        method: 'delete',
        path: '/book',
        tag: '书籍模块',
        summary: '批量删除书籍',
        auth: true,
        query: bookIdsQuery,
        responses: { 200: { description: '删除结果' } }
    },

    // 标签模块
    {
        method: 'get',
        path: '/tag',
        tag: '标签模块',
        summary: '获取标签列表',
        query: tagListQuery,
        responses: { 200: { description: '标签列表' } }
    },
    {
        method: 'get',
        path: '/tag/search',
        tag: '标签模块',
        summary: '分页搜索标签',
        query: tagSearchQuery,
        responses: { 200: { description: '分页标签列表' } }
    },
    {
        method: 'get',
        path: '/tag/{id}',
        tag: '标签模块',
        summary: '获取单个标签',
        params: tagIdParams,
        responses: { 200: { description: '标签详情' } }
    },
    {
        method: 'post',
        path: '/tag',
        tag: '标签模块',
        summary: '新增或更新标签',
        auth: true,
        body: tagSaveBody,
        responses: { 200: { description: '保存结果' } }
    },
    {
        method: 'delete',
        path: '/tag',
        tag: '标签模块',
        summary: '批量删除标签',
        auth: true,
        query: tagIdsQuery,
        responses: { 200: { description: '删除结果' } }
    },

    // 微信读书模块
    {
        method: 'post',
        path: '/weread/gateway',
        tag: '微信读书模块',
        summary: '转发微信读书 Agent Gateway 请求',
        auth: true,
        body: wereadGatewayBody,
        responses: { 200: { description: '微信读书网关响应' } }
    },

    // AI 模块
    {
        method: 'get',
        path: '/ai/conversations',
        tag: 'AI 模块',
        summary: '获取当前用户的 AI 会话列表',
        auth: true,
        responses: { 200: { description: 'AI 会话列表' } }
    },
    {
        method: 'get',
        path: '/ai/conversations/{id}/messages',
        tag: 'AI 模块',
        summary: '获取当前用户指定 AI 会话的消息',
        auth: true,
        params: conversationIdParams,
        responses: { 200: { description: '会话消息列表' }, 404: { description: '会话不存在' } }
    },
    {
        method: 'delete',
        path: '/ai/conversations/{id}',
        tag: 'AI 模块',
        summary: '删除当前用户的 AI 会话',
        auth: true,
        params: conversationIdParams,
        responses: { 200: { description: '删除成功' }, 404: { description: '会话不存在或无权访问' } }
    },
    {
        method: 'post',
        path: '/ai/chat',
        tag: 'AI 模块',
        summary: '与图书管理 AI 对话（SSE 流式）',
        description: '仅登录用户可用，使用 SSE 流式返回 Agent 状态、工具调用和回答。',
        auth: true,
        body: chatBody,
        responses: {
            200: {
                description: 'SSE 流式响应',
                content: {
                    'text/event-stream': {
                        schema: { type: 'string' }
                    }
                }
            },
            400: { description: '请求参数错误' }
        }
    }
];

export const buildOpenApiSpec = () => {
    const paths = {};

    for (const route of ROUTES) {
        const parameters = [
            ...toParameters(route.params, 'path'),
            ...toParameters(route.query, 'query')
        ];

        const operation = {
            summary: route.summary,
            ...(route.description ? { description: route.description } : {}),
            tags: [route.tag],
            ...(route.auth ? { security: [{ sessionCookie: [] }] } : {}),
            ...(parameters.length > 0 ? { parameters } : {}),
            ...(route.body
                ? {
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: toOpenApiSchema(route.body)
                            }
                        }
                    }
                }
                : {}),
            responses: route.responses
        };

        paths[route.path] = {
            ...paths[route.path],
            [route.method]: operation
        };
    }

    return {
        openapi: '3.1.0',
        info: {
            title: '鲲鹏图书借阅系统 API',
            version: '1.0.0'
        },
        servers: [{ url: '/api' }],
        tags: [
            { name: '用户模块' },
            { name: '书籍模块' },
            { name: '标签模块' },
            { name: '微信读书模块' },
            { name: 'AI 模块' }
        ],
        components: {
            securitySchemes: {
                sessionCookie: {
                    type: 'apiKey',
                    in: 'cookie',
                    name: 'koa:sess',
                    description: '登录后由服务端写入的签名 session cookie'
                }
            }
        },
        paths
    };
};
