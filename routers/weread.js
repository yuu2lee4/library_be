import Router from '@koa/router';
import config from 'config';
import * as auth from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { createRateLimiter } from '../middlewares/rateLimit.js';
import { wereadGatewayBody } from '../validate/weread.schema.js';

// https://github.com/Tencent/WeChatReading/blob/main/skills/SKILL.md

const router = new Router({ prefix: '/weread' });
const WEREAD_TIMEOUT_MS = 15_000;

router.post(
    '/gateway',
    validate({ body: wereadGatewayBody }),
    auth.isLogin,
    createRateLimiter({ limit: 30, windowMs: 60_000 }),
    async ctx => {
        const wereadConfig = config.get('weread');
        const response = await fetch(wereadConfig.gateway, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${wereadConfig.apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                ...ctx.state.input.body,
                skill_version: wereadConfig.skillVersion
            }),
            signal: AbortSignal.timeout(WEREAD_TIMEOUT_MS)
        });

        const responseText = await response.text();
        let responseBody;
        try {
            responseBody = JSON.parse(responseText);
        }
        catch {
            responseBody = responseText;
        }

        ctx.status = response.status;
        ctx.body = responseBody;
    }
);

export default router;
