export const createRateLimiter = ({ limit = 30, windowMs = 60_000 } = {}) => {
    const windows = new Map();

    const cleanup = () => {
        const cutoff = Date.now() - windowMs;
        for (const [key, timestamps] of windows) {
            const recent = timestamps.filter(timestamp => timestamp > cutoff);
            if (recent.length === 0) {
                windows.delete(key);
            }
            else {
                windows.set(key, recent);
            }
        }
    };

    const timer = setInterval(cleanup, Math.max(windowMs, 60_000));
    timer.unref?.();

    return async (ctx, next) => {
        const key = ctx.session?.user?._id?.toString() || ctx.ip;
        const now = Date.now();
        const current = windows.get(key) || [];
        const recent = current.filter(timestamp => timestamp > now - windowMs);

        if (recent.length >= limit) {
            const retryAfter = Math.ceil((recent[0] + windowMs - now) / 1000);
            ctx.set('Retry-After', String(retryAfter));
            ctx.status = 429;
            ctx.body = { code: 429, msg: '请求过于频繁，请稍后再试' };
            return;
        }

        recent.push(now);
        windows.set(key, recent);
        await next();
    };
};
