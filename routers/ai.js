import Router from '@koa/router';
import * as auth from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { createRateLimiter } from '../middlewares/rateLimit.js';
import * as Ai from '../controllers/ai.js';
import { chatBody, conversationIdParams } from '../validate/ai.schema.js';

const router = new Router({ prefix: '/ai' });
const aiChatRateLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });

router.get('/public-config', Ai.publicConfig);
router.get('/conversations', auth.isLogin, Ai.history);
router.get('/conversations/:id/messages', auth.isLogin, validate({ params: conversationIdParams }), Ai.messages);
router.delete('/conversations/:id', auth.isLogin, validate({ params: conversationIdParams }), Ai.removeConversation);
router.post('/chat', auth.isLogin, aiChatRateLimiter, validate({ body: chatBody }), Ai.chat);

// Admin AI audit & config endpoints
router.get('/admin/overview', auth.isLogin, auth.isAdmin, Ai.adminOverview);
router.get('/admin/conversations', auth.isLogin, auth.isAdmin, Ai.adminConversations);
router.get('/admin/conversations/:id/messages', auth.isLogin, auth.isAdmin, validate({ params: conversationIdParams }), Ai.adminConversationMessages);
router.delete('/admin/conversations/:id', auth.isLogin, auth.isAdmin, validate({ params: conversationIdParams }), Ai.adminRemoveConversation);
router.get('/admin/config', auth.isLogin, auth.isAdmin, Ai.adminGetConfig);
router.put('/admin/config', auth.isLogin, auth.isAdmin, Ai.adminUpdateConfig);
router.post('/admin/test-connection', auth.isLogin, auth.isAdmin, Ai.adminTestConnection);

export default router;
