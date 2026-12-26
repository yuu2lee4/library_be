import { randomInt } from 'node:crypto';
import config from 'config';
import User, { needsPasswordRehash } from '../models/user.js';
import Book from '../models/book.js';
import mailer from '../utils/mailer.js';
import * as ldap from '../utils/ldap.js';

const PIN_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PIN_LENGTH = 5;

const generatePin = () => Array.from(
    { length: PIN_LENGTH },
    () => PIN_CHARS[randomInt(0, PIN_CHARS.length)]
).join('');

export const publicUser = user => {
    const data = user?.toObject ? user.toObject() : { ...user };
    delete data.password;
    return data;
};

export const register = async ctx => {
    const { name, password } = ctx.state.input?.body ?? ctx.request.body;
    const existing = await User.findOne({ name }).lean().exec();
    if (existing) {
        ctx.body = { code: 200, msg: '该邮箱已被注册！' };
        return;
    }

    const user = new User({ name, password });
    const newUser = await user.save();
    if (newUser) {
        delete ctx.session.pin;
        ctx.session.user = publicUser(newUser);
        ctx.body = { code: 0, data: ctx.session.user };
    }
};

export const getUser = async ctx => {
    const user = await User.findById(ctx.session.user._id);
    if (!user) {
        delete ctx.session.user;
        ctx.body = { code: 403, msg: '未登录' };
        return;
    }
    ctx.session.user = publicUser(user);
    ctx.body = { code: 0, data: ctx.session.user };
};

export const ldapLogin = async ctx => {
    try {
        const ldapOpt = config.has('ldap') ? config.get('ldap') : null;
        if (!ldapOpt) {
            ctx.body = { code: 208, msg: '未开启ldap功能' };
            return;
        }
        const { name, password } = ctx.state.input?.body ?? ctx.request.body;
        await ldap.ldapQuery(name, password, ldapOpt);

        let user = await User.findOne({ name });
        if (!user || !user._id) {
            user = new User({ name, password });
            user = await user.save();
        }
        ctx.session.user = publicUser(user);
        ctx.body = { code: 0, data: ctx.session.user };
    }
    catch (error) {
        ctx.body = { code: 401, msg: error.message };
    }
};

export const login = async ctx => {
    const { name, password } = ctx.state.input?.body ?? ctx.request.body;
    const user = await User.findOne({ name }).exec();
    if (!user) {
        ctx.body = { code: 201, msg: '用户名或密码错误！' };
        return;
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
        ctx.body = { code: 202, msg: '用户名或密码错误！' };
        return;
    }

    if (needsPasswordRehash(user.password)) {
        user.password = password;
        await user.save();
    }

    ctx.session.user = publicUser(user);
    ctx.body = { code: 0, data: ctx.session.user };
};

export const logout = async ctx => {
    if (ctx.session.user) {
        delete ctx.session.user;
    }
    ctx.body = { code: 0, data: true };
};

export const getPin = async ctx => {
    if (ctx.session.pin) {
        ctx.body = { code: 203, msg: '不要频繁获取验证码！' };
        return;
    }

    const { name, checkUser } = ctx.state.input?.body ?? ctx.request.body;
    const user = await User.findOne({ name }).lean().exec();
    // checkUser 为 true 代表 user 必须存在才能发邮件（用在修改密码），false 表示 user 不存在才能发邮件（用在注册）
    if (checkUser && !user) {
        ctx.body = { code: 204, msg: '该用户不存在！' };
        return;
    }
    if (!checkUser && user) {
        ctx.body = { code: 204, msg: '该邮箱已被注册！' };
        return;
    }

    const pin = generatePin();
    const mailOptions = {
        from: config.get('mail.auth.user'),
        to: name,
        subject: '鲲鹏读书验证码',
        text: `这是您的邮箱注册验证码${pin}，请在两分钟内使用哦`,
        html: ''
    };

    try {
        await mailer.sendMail(mailOptions);
        ctx.session.pin = {
            code: pin,
            email: name
        };
        ctx.body = { code: 0, data: true };
    }
    catch (error) {
        console.error('send pin mail failed:', error);
        ctx.body = { code: 204, msg: '验证邮件发送失败！' };
    }
};

export const borrow = async ctx => {
    const { id: bookId } = ctx.state.input?.body ?? ctx.request.body;
    const user = await User.findById(ctx.session.user._id);
    if (!user) {
        ctx.status = 404;
        ctx.body = { code: 404, msg: '用户不存在' };
        return;
    }
    if (user.borrowedBooks.length > 2) {
        ctx.body = { code: 206, msg: '最多只能同时借三本书哦！' };
        return;
    }
    if (user.borrowedBooks.some(book => book.id.toString() === bookId)) {
        ctx.body = { code: 204, msg: '您已经借过相同的书了！' };
        return;
    }

    const book = await Book.findById(bookId).lean().exec();
    if (!book) {
        ctx.status = 404;
        ctx.body = { code: 404, msg: '书籍不存在' };
        return;
    }

    const borrowedIdentifiers = new Set((book.borrowers || []).map(borrower => borrower.identifier));
    const identifier = (book.identifierList || []).find(item => !borrowedIdentifiers.has(item));
    if (identifier === undefined) {
        ctx.body = { code: 207, msg: '该书已被借完！' };
        return;
    }

    const updatedBook = await Book.findOneAndUpdate(
        { _id: bookId, 'borrowers.identifier': { $ne: identifier } },
        { $push: { borrowers: { name: user.name, identifier, date: new Date() } } },
        { returnDocument: 'after' }
    ).exec();

    if (!updatedBook) {
        ctx.body = { code: 207, msg: '该书已被借完！' };
        return;
    }

    try {
        user.borrowedBooks.push({ id: bookId, identifier });
        await user.save();
    }
    catch (error) {
        await Book.updateOne(
            { _id: bookId },
            { $pull: { borrowers: { identifier, name: user.name } } }
        ).catch(() => {});
        throw error;
    }

    ctx.body = { code: 0, data: identifier };
};

export const returnBook = async ctx => {
    const { id: bookId } = ctx.state.input?.body ?? ctx.request.body;
    const user = await User.findById(ctx.session.user._id);
    if (!user) {
        ctx.status = 404;
        ctx.body = { code: 404, msg: '用户不存在' };
        return;
    }

    const borrowedIndex = user.borrowedBooks.findIndex(book => book.id.toString() === bookId);
    if (borrowedIndex === -1) {
        ctx.body = { code: 204, msg: '你没有借该书！' };
        return;
    }

    const borrowedBook = user.borrowedBooks[borrowedIndex];
    const book = await Book.findById(bookId);
    if (!book) {
        ctx.status = 404;
        ctx.body = { code: 404, msg: '书籍不存在' };
        return;
    }

    const borrowerIndex = book.borrowers.findIndex(
        borrower => borrower.identifier === borrowedBook.identifier
    );
    if (borrowerIndex === -1) {
        ctx.status = 409;
        ctx.body = { code: 409, msg: '借阅记录不一致' };
        return;
    }

    book.borrowers.splice(borrowerIndex, 1);
    user.borrowedBooks.splice(borrowedIndex, 1);
    await Promise.all([book.save(), user.save()]);
    ctx.body = { code: 0, data: true };
};

export const resetPassword = async ctx => {
    const { name, password } = ctx.state.input?.body ?? ctx.request.body;
    const user = await User.findOne({ name }).exec();
    if (!user) {
        ctx.body = { code: 200, msg: '该用户不存在！' };
        return;
    }

    user.password = password;
    await user.save();
    delete ctx.session.pin;
    ctx.body = { code: 0, data: true };
};
