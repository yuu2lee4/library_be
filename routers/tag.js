import Router from '@koa/router';
import * as Tag from '../controllers/tag.js';
import * as auth from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
    tagIdParams,
    tagIdsQuery,
    tagListQuery,
    tagSaveBody,
    tagSearchQuery
} from '../validate/tag.schema.js';

const router = new Router({ prefix: '/tag' });

router.get('/', validate({ query: tagListQuery }), Tag.list);
router.get('/search', validate({ query: tagSearchQuery }), Tag.search);
router.get('/:id', validate({ params: tagIdParams }), Tag.get);
router.post('/', auth.isLogin, auth.isAdmin, validate({ body: tagSaveBody }), Tag.save);
router.delete('/', auth.isLogin, auth.isAdmin, validate({ query: tagIdsQuery }), Tag.deleteMany);

export default router;
