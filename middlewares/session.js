import { randomBytes } from 'node:crypto';
import Session from '../models/session.js';

const DEFAULT_MAX_AGE = 24 * 60 * 60 * 1000;

const createMongoSessionStore = () => ({
    async get(sid) {
        const doc = await Session.findOne({
            _id: sid,
            expireAt: { $gt: new Date() }
        }).lean().exec();
        return doc?.data || null;
    },
    async set(sid, data, maxAge) {
        const expireAt = new Date(Date.now() + maxAge);
        await Session.updateOne(
            { _id: sid },
            { $set: { data, expireAt } },
            { upsert: true }
        ).exec();
    },
    async destroy(sid) {
        await Session.deleteOne({ _id: sid }).exec();
    }
});

const serialize = value => JSON.stringify(value ?? {});

export const createSessionMiddleware = ({
    cookieName = 'koa:sess',
    cookie = () => ({}),
    store = createMongoSessionStore()
} = {}) => async (ctx, next) => {
    let sid = ctx.cookies.get(cookieName, { signed: true });
    let initialData = null;

    if (sid) {
        initialData = await store.get(sid);
        if (!initialData) {
            sid = undefined;
        }
    }

    ctx.session = initialData ? JSON.parse(JSON.stringify(initialData)) : {};
    const beforeSnapshot = serialize(ctx.session);

    await next();

    const currentSession = ctx.session && typeof ctx.session === 'object' ? ctx.session : {};
    const keys = Object.keys(currentSession);
    const cookieOpts = typeof cookie === 'function' ? cookie(ctx) : cookie;
    const maxAge = cookieOpts?.maxAge ?? DEFAULT_MAX_AGE;

    if (keys.length === 0) {
        if (sid) {
            await store.destroy(sid);
            ctx.cookies.set(cookieName, '', {
                signed: true,
                httpOnly: true,
                sameSite: 'lax',
                ...cookieOpts,
                maxAge: 0
            });
        }
        return;
    }

    const afterSnapshot = serialize(currentSession);
    if (!sid || afterSnapshot !== beforeSnapshot) {
        sid = sid || randomBytes(24).toString('hex');
        await store.set(sid, currentSession, maxAge);
        ctx.cookies.set(cookieName, sid, {
            signed: true,
            httpOnly: true,
            sameSite: 'lax',
            ...cookieOpts,
            maxAge
        });
    }
};
