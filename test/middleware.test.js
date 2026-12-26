import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../middlewares/validate.js';
import { verifyPin } from '../middlewares/verifyPin.js';
import { createRateLimiter } from '../middlewares/rateLimit.js';
import { createSessionMiddleware } from '../middlewares/session.js';
import { loginSchema } from '../validate/user.schema.js';

const contextFor = body => ({
    request: { body },
    query: {},
    params: {},
    state: {}
});

const createMemoryStore = () => {
    const records = new Map();
    return {
        records,
        async get(sid) {
            return records.get(sid)?.data ?? null;
        },
        async set(sid, data, maxAge) {
            records.set(sid, { data, maxAge });
        },
        async destroy(sid) {
            records.delete(sid);
        }
    };
};

const createCookieJar = () => {
    const jar = new Map();
    return {
        jar,
        get(name) {
            return jar.get(name)?.value;
        },
        set(name, value, options) {
            jar.set(name, { value, options });
        }
    };
};

describe('validate middleware', () => {
    it('stores parsed data and calls next for valid input', async () => {
        const ctx = contextFor({
            name: 'user@example.com',
            password: 'abc123'
        });
        let nextCalled = false;

        await validate({ body: loginSchema })(ctx, async () => {
            nextCalled = true;
        });

        assert.equal(nextCalled, true);
        assert.deepEqual(ctx.state.input.body, {
            name: 'user@example.com',
            password: 'abc123'
        });
    });

    it('returns 400 and stops for invalid input', async () => {
        const ctx = contextFor({
            name: 'invalid-email',
            password: 'x'
        });
        let nextCalled = false;

        await validate({ body: loginSchema })(ctx, async () => {
            nextCalled = true;
        });

        assert.equal(ctx.status, 400);
        assert.equal(ctx.body.code, 400);
        assert.equal(ctx.body.msg, '请求参数错误');
        assert.equal(ctx.body.errors.length, 2);
        assert.equal(nextCalled, false);
    });
});

describe('verifyPin middleware', () => {
    const validInput = {
        name: 'user@example.com',
        pin: 'a1b2c'
    };

    it('returns 205 when the pin session is missing', async () => {
        const ctx = {
            state: { input: { body: validInput } },
            session: {}
        };
        let nextCalled = false;

        await verifyPin(ctx, async () => {
            nextCalled = true;
        });

        assert.equal(ctx.status, 400);
        assert.equal(ctx.body.code, 205);
        assert.equal(nextCalled, false);
    });

    it('returns 207 for an incorrect pin', async () => {
        const ctx = {
            state: { input: { body: validInput } },
            session: { pin: { code: 'WRONG', email: validInput.name } }
        };

        await verifyPin(ctx, async () => {
            throw new Error('next should not be called');
        });

        assert.equal(ctx.status, 400);
        assert.equal(ctx.body.code, 207);
    });

    it('returns 208 when the email does not match', async () => {
        const ctx = {
            state: { input: { body: validInput } },
            session: { pin: { code: 'A1B2C', email: 'other@example.com' } }
        };

        await verifyPin(ctx, async () => {
            throw new Error('next should not be called');
        });

        assert.equal(ctx.status, 400);
        assert.equal(ctx.body.code, 208);
    });

    it('calls next for a matching pin and email', async () => {
        const ctx = {
            state: { input: { body: validInput } },
            session: { pin: { code: 'A1B2C', email: validInput.name } }
        };
        let nextCalled = false;

        await verifyPin(ctx, async () => {
            nextCalled = true;
        });

        assert.equal(nextCalled, true);
    });
});

describe('rate limit middleware', () => {
    it('returns 429 after reaching the request limit', async () => {
        const rateLimiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
        const context = {
            ip: '127.0.0.1',
            session: {},
            set(name, value) {
                this.headers = { ...this.headers, [name]: value };
            }
        };

        await rateLimiter(context, async () => {});
        await rateLimiter(context, async () => {
            throw new Error('next should not be called');
        });

        assert.equal(context.status, 429);
        assert.equal(context.body.code, 429);
        assert.equal(context.headers['Retry-After'], '60');
    });

    it('isolates rate limit counters between separate limiter instances', async () => {
        const limiterA = createRateLimiter({ limit: 1, windowMs: 60_000 });
        const limiterB = createRateLimiter({ limit: 1, windowMs: 60_000 });
        const contextA = { ip: '10.0.0.1', session: {}, set() {} };
        const contextB = { ip: '10.0.0.1', session: {}, set() {} };
        let calledB = false;

        await limiterA(contextA, async () => {});
        await limiterB(contextB, async () => {
            calledB = true;
        });

        assert.equal(calledB, true);
    });
});

describe('session middleware', () => {
    it('persists new session data, reloads it on subsequent requests, and destroys on logout', async () => {
        const store = createMemoryStore();
        const cookies = createCookieJar();
        const middleware = createSessionMiddleware({
            store,
            cookie: ctx => ({ maxAge: ctx.session.pin ? 120_000 : 86_400_000 })
        });

        const loginCtx = { cookies };
        await middleware(loginCtx, async () => {
            loginCtx.session.user = { _id: 'u1', name: 'a@b.com' };
        });

        const sid = cookies.get('koa:sess');
        assert.ok(sid);
        assert.equal(store.records.get(sid).maxAge, 86_400_000);

        const profileCtx = { cookies };
        await middleware(profileCtx, async () => {
            assert.deepEqual(profileCtx.session.user, { _id: 'u1', name: 'a@b.com' });
        });

        const logoutCtx = { cookies };
        await middleware(logoutCtx, async () => {
            delete logoutCtx.session.user;
        });

        assert.equal(store.records.has(sid), false);
        assert.equal(cookies.jar.get('koa:sess').options.maxAge, 0);
    });
});