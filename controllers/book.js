import fs from 'node:fs/promises';
import path from 'node:path';
import config from 'config';
import writeXlsxFile from 'write-excel-file/node';
import { format } from 'date-fns';
import Book from '../models/book.js';

const EXPORT_FILE_PREFIX = '借书人列表-';
const EXPORT_RETENTION_MS = 24 * 60 * 60 * 1000;
const ISBN_FETCH_TIMEOUT_MS = 10_000;

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const cleanupOldExports = async uploadDir => {
    try {
        const files = await fs.readdir(uploadDir);
        const cutoff = Date.now() - EXPORT_RETENTION_MS;
        await Promise.all(files.map(async file => {
            if (!file.startsWith(EXPORT_FILE_PREFIX) || !file.endsWith('.xlsx')) return;
            const fullPath = path.join(uploadDir, file);
            const stat = await fs.stat(fullPath).catch(() => null);
            if (stat && stat.mtimeMs < cutoff) {
                await fs.unlink(fullPath).catch(() => {});
            }
        }));
    }
    catch {
        // Ignore cleanup errors so export still succeeds
    }
};

export const save = async ctx => {
    const payload = ctx.state.input?.body ?? ctx.request.body;
    const { _id: id, ...fields } = payload;

    if (id) {
        const book = await Book.findById(id);
        if (!book) {
            ctx.body = { code: 101, msg: '未查询到书籍!' };
            return;
        }
        Object.assign(book, fields);
        await book.save();
        ctx.body = { code: 0, data: true };
        return;
    }

    const existing = await Book.findOne({ isbn: fields.isbn }).lean().exec();
    if (existing) {
        ctx.body = { code: 100, msg: '该书籍已存在！' };
        return;
    }

    const newBook = await Book.create(fields);
    if (newBook) {
        ctx.body = { code: 0, data: true };
    }
};

export const get = async ctx => {
    const { id } = ctx.state.input?.params ?? ctx.params;
    const book = await Book.findById(id).lean().exec();
    if (!book) {
        ctx.body = { code: 101, msg: '未查询到书籍!' };
        return;
    }
    ctx.body = { code: 0, data: book };
};

export const list = async ctx => {
    const query = ctx.state.input?.query ?? ctx.query;
    const filter = query.ids
        ? { _id: { $in: query.ids.split(',').filter(Boolean) } }
        : {};
    const books = await Book.find(filter)
        .sort({ 'meta.updateAt': -1 })
        .lean()
        .exec();
    ctx.body = { code: 0, data: books };
};

export const search = async ctx => {
    const query = ctx.state.input?.query ?? ctx.query;
    const pageSize = Number(query.pageSize) || 10;
    const page = Number(query.page) || 1;
    const skipNum = (page - 1) * pageSize;

    const filter = query.title
        ? { title: new RegExp(escapeRegExp(query.title), 'i') }
        : {};

    const [books, total] = await Promise.all([
        Book.find(filter)
            .limit(pageSize)
            .skip(skipNum)
            .sort({ 'meta.updateAt': -1 })
            .lean()
            .exec(),
        Book.countDocuments(filter)
    ]);

    if (books.length) {
        ctx.body = {
            code: 0,
            data: {
                results: books,
                page,
                pageSize,
                total
            }
        };
    }
    else {
        ctx.body = { code: 101, msg: '未查询到书籍!' };
    }
};

export const getBorrowedBooks = async ctx => {
    const query = ctx.state.input?.query ?? ctx.query;
    const pageSize = Number(query.pageSize) || 10;
    const page = Number(query.page) || 1;
    const skipNum = (page - 1) * pageSize;
    const filter = { borrowers: { $not: { $size: 0 } } };

    const [books, total] = await Promise.all([
        Book.find(filter)
            .limit(pageSize)
            .skip(skipNum)
            .sort({ 'meta.updateAt': -1 })
            .lean()
            .exec(),
        Book.countDocuments(filter)
    ]);

    if (books.length) {
        ctx.body = {
            code: 0,
            data: {
                results: books,
                page,
                pageSize,
                total
            }
        };
    }
    else {
        ctx.body = { code: 102, msg: '没有借出的书籍!' };
    }
};

export const exportBorrowedBooks = async ctx => {
    const query = ctx.state.input?.query ?? ctx.query;
    const filter = query.ids
        ? { _id: { $in: query.ids.split(',').filter(Boolean) } }
        : { borrowers: { $not: { $size: 0 } } };

    const books = await Book.find(filter)
        .sort({ 'meta.updateAt': -1 })
        .lean()
        .exec();

    const rows = [];
    for (const book of books) {
        for (const borrower of book.borrowers || []) {
            rows.push({
                id: book._id.toString(),
                title: book.title || '',
                isbn: book.isbn || '',
                author: book.author || '',
                borrowerName: borrower.name || '',
                identifier: borrower.identifier || '',
                date: borrower.date ? new Date(borrower.date) : null
            });
        }
    }

    const schema = [
        { column: 'id', type: String, value: row => row.id, width: 26 },
        { column: '书名', type: String, value: row => row.title, width: 24 },
        { column: 'ISBN', type: String, value: row => row.isbn, width: 18 },
        { column: '作者', type: String, value: row => row.author, width: 18 },
        { column: '借书人', type: String, value: row => row.borrowerName, width: 24 },
        { column: '书籍编号', type: String, value: row => row.identifier, width: 16 },
        { column: '借出时间', type: Date, format: 'yyyy-mm-dd hh:mm:ss', value: row => row.date, width: 22 }
    ];

    const uploadDir = path.resolve('upload');
    await fs.mkdir(uploadDir, { recursive: true });
    await cleanupOldExports(uploadDir);

    const filename = `${EXPORT_FILE_PREFIX}${format(new Date(), 'yyyy-MM-ddTHH-mm-ss')}.xlsx`;
    await writeXlsxFile(rows, {
        schema,
        sheet: '借出列表',
        filePath: path.join(uploadDir, filename)
    });

    const { url, port } = config.get('server');
    ctx.body = { code: 0, data: `${url}:${port}/${filename}` };
};

export const deleteOne = async ctx => {
    const { id } = ctx.state.input?.params ?? ctx.params;
    await Book.deleteOne({ _id: id }).exec();
    ctx.body = { code: 0, data: true };
};

export const deleteMany = async ctx => {
    const { ids } = ctx.state.input?.query ?? ctx.query;
    const idList = ids.split(',').filter(Boolean);
    await Book.deleteMany({ _id: { $in: idList } }).exec();
    ctx.body = { code: 0, data: true };
};

export const getByISBN = async ctx => {
    const rawIsbn = (ctx.state.input?.params ?? ctx.params).isbn;
    const isbn = rawIsbn.replace(/[-\s]/g, '');
    if (!/^(?:\d{10}|\d{13})$/.test(isbn)) {
        ctx.body = { code: 103, msg: 'ISBN格式不正确' };
        return;
    }

    try {
        const openLibraryURL = config.get('openLibrary.url');
        const openLibraryCoverURL = config.get('openLibrary.coverURL');

        if (config.get('mock.enable')) {
            ctx.body = {
                code: 0,
                data: {
                    isbn,
                    detailURL: `${openLibraryURL}/works/OL45804W`,
                    title: 'Fantastic Mr Fox',
                    author: 'Roald Dahl',
                    image: `${openLibraryCoverURL}/b/id/6498519-L.jpg`,
                    summary: 'this is a good book'
                }
            };
            return;
        }

        const searchRes = await fetch(
            `${openLibraryURL}/search.json?isbn=${encodeURIComponent(isbn)}`,
            { signal: AbortSignal.timeout(ISBN_FETCH_TIMEOUT_MS) }
        );
        if (!searchRes.ok) {
            ctx.body = { code: 104, msg: 'Open Library服务异常' };
            return;
        }

        const searchData = await searchRes.json();
        const book = searchData.docs?.[0];
        if (!book) {
            ctx.body = { code: 103, msg: '未查询到书籍' };
            return;
        }

        let summary = '';
        if (book.key) {
            const detailRes = await fetch(
                `${openLibraryURL}${book.key}.json`,
                { signal: AbortSignal.timeout(ISBN_FETCH_TIMEOUT_MS) }
            );
            if (detailRes.ok) {
                const detail = await detailRes.json();
                summary = typeof detail.description === 'string'
                    ? detail.description
                    : detail.description?.value || '';
            }
        }

        ctx.body = {
            code: 0,
            data: {
                isbn,
                detailURL: book.key ? `${openLibraryURL}${book.key}` : '',
                title: book.title || '',
                author: book.author_name?.join(', ') || '',
                image: book.cover_i
                    ? `${openLibraryCoverURL}/b/id/${book.cover_i}-L.jpg`
                    : '',
                summary
            }
        };
    }
    catch {
        ctx.body = { code: 104, msg: 'ISBN服务请求失败' };
    }
};
