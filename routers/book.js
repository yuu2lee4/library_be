import Router from '@koa/router';
import * as Book from '../controllers/book.js';
import * as auth from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
    bookIdParams,
    bookIdsQuery,
    bookListQuery,
    bookSaveBody,
    bookSearchQuery,
    isbnParams
} from '../validate/book.schema.js';

const router = new Router({ prefix: '/book' });

router.get('/', validate({ query: bookListQuery }), Book.list);
router.get('/isbn/:isbn', validate({ params: isbnParams }), Book.getByISBN);
router.get('/search', validate({ query: bookSearchQuery }), Book.search);
router.get('/getBorrowedBooks', auth.isLogin, auth.isAdmin, validate({ query: bookSearchQuery }), Book.getBorrowedBooks);
router.get('/export', auth.isLogin, auth.isAdmin, validate({ query: bookListQuery }), Book.exportBorrowedBooks);
router.get('/:id', validate({ params: bookIdParams }), Book.get);
router.post('/', auth.isLogin, auth.isAdmin, validate({ body: bookSaveBody }), Book.save);
router.delete('/:id', auth.isLogin, auth.isAdmin, validate({ params: bookIdParams }), Book.deleteOne);
router.delete('/', auth.isLogin, auth.isAdmin, validate({ query: bookIdsQuery }), Book.deleteMany);

export default router;
