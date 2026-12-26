import Router from '@koa/router';
import * as auth from '../middlewares/auth.js';
import * as Stats from '../controllers/stats.js';

const router = new Router({ prefix: '/stats' });

/**
 * @openapi
 * /stats/dashboard:
 *   get:
 *     summary: 获取后台 Dashboard 统计数据
 *     tags: [统计模块]
 *     security: [{ sessionCookie: [] }]
 *     responses:
 *       200:
 *         description: 统计数据
 */
router.get('/dashboard', auth.isLogin, auth.isAdmin, Stats.dashboard);

export default router;
