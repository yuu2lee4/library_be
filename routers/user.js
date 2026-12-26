import Router from '@koa/router';
import * as User from '../controllers/user.js';
import * as auth from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { verifyPin } from '../middlewares/verifyPin.js';
import { createRateLimiter } from '../middlewares/rateLimit.js';
import {
    borrowSchema,
    getPinSchema,
    ldapLoginSchema,
    loginSchema,
    registerSchema,
    resetPasswordSchema,
    returnSchema
} from '../validate/user.schema.js';

const router = new Router({ prefix: '/user' });
const authRateLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });
const pinRateLimiter = createRateLimiter({ limit: 5, windowMs: 60_000 });

router.post('/register', authRateLimiter, validate({ body: registerSchema }), verifyPin, User.register);
router.post('/resetPassword', authRateLimiter, validate({ body: resetPasswordSchema }), verifyPin, User.resetPassword);
router.post('/login', authRateLimiter, validate({ body: loginSchema }), User.login);
router.post('/ldapLogin', authRateLimiter, validate({ body: ldapLoginSchema }), User.ldapLogin);
router.post('/borrow', auth.isLogin, validate({ body: borrowSchema }), User.borrow);
router.post('/return', auth.isLogin, validate({ body: returnSchema }), User.returnBook);
router.post('/getPin', pinRateLimiter, validate({ body: getPinSchema }), User.getPin);
router.get('/', auth.isLogin, User.getUser);
router.get('/logout', User.logout);

export default router;
