import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Agent } from '../utils/ai/agent.js';

describe('AI agent', () => {
    it('passes recent conversation messages before the new question', async () => {
        let receivedMessages;
        const agent = new Agent({
            llm: {
                async chat({ messages }) {
                    receivedMessages = messages.map(message => ({ ...message }));
                    return { role: 'assistant', content: '回答' };
                }
            }
        });

        await agent.run('当前问题', [
            { role: 'user', content: '之前的问题' },
            { role: 'assistant', content: '之前的回答' }
        ]);

        assert.deepEqual(receivedMessages.map(message => message.content), [
            '你是图书管理系统的 AI 助手，只能回答书籍、作者、ISBN、馆藏、借阅和图书公开资料相关问题。\n非书籍问题必须拒绝回答。\n涉及当前馆藏或当前用户借阅信息时必须调用对应工具，不能猜测。\n需要实时公开资料时调用 web_search。\n不得请求、展示或推测密码、session、其他用户信息。\n每次只能选择一个动作。',
            '之前的问题',
            '之前的回答',
            '当前问题'
        ]);
    });

    it('executes multiple tool calls returned in a single assistant turn', async () => {
        let step = 0;
        const calledTools = [];
        const agent = new Agent({
            llm: {
                async chat({ messages }) {
                    step += 1;
                    if (step === 1) {
                        return {
                            role: 'assistant',
                            content: null,
                            tool_calls: [
                                { id: 'call_1', type: 'function', function: { name: 'tool_a', arguments: '{"q":"a"}' } },
                                { id: 'call_2', type: 'function', function: { name: 'tool_b', arguments: '{"q":"b"}' } }
                            ]
                        };
                    }
                    const toolResponses = messages.filter(item => item.role === 'tool');
                    assert.equal(toolResponses.length, 2);
                    return { role: 'assistant', content: '完成' };
                }
            },
            tools: [
                {
                    name: 'tool_a',
                    description: 'A',
                    async execute(args) {
                        calledTools.push(['tool_a', args.q]);
                        return { ok: 'a' };
                    }
                },
                {
                    name: 'tool_b',
                    description: 'B',
                    async execute(args) {
                        calledTools.push(['tool_b', args.q]);
                        return { ok: 'b' };
                    }
                }
            ]
        });

        const answer = await agent.run('查两个工具');
        assert.equal(answer, '完成');
        assert.deepEqual(calledTools, [['tool_a', 'a'], ['tool_b', 'b']]);
    });

    it('stops immediately when signal is already aborted', async () => {
        const controller = new AbortController();
        controller.abort();
        const agent = new Agent({
            signal: controller.signal,
            llm: {
                async chat() {
                    throw new Error('should not be called');
                }
            }
        });

        await assert.rejects(() => agent.run('问题'), /请求已取消/);
    });
});
