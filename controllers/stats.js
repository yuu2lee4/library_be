import { format, subDays, startOfDay } from 'date-fns';
import Book from '../models/book.js';
import Tag from '../models/tag.js';
import User from '../models/user.js';
import AiConversation from '../models/aiConversation.js';
import AiMessage from '../models/aiMessage.js';

export const dashboard = async ctx => {
    const today = startOfDay(new Date());
    const days = 14;
    const trendStart = subDays(today, days - 1);

    const [
        bookSummaryAgg,
        categoryStats,
        borrowTrendAgg,
        topBorrowedBooks,
        lowStockBooks,
        tagAgg,
        userCount,
        activeBorrowerCount,
        topBorrowers,
        aiConversationCount,
        aiMessageCount
    ] = await Promise.all([
        Book.aggregate([
            {
                $project: {
                    copies: { $size: { $ifNull: ['$identifierList', []] } },
                    borrowed: { $size: { $ifNull: ['$borrowers', []] } }
                }
            },
            {
                $group: {
                    _id: null,
                    bookTitleCount: { $sum: 1 },
                    totalCopies: { $sum: '$copies' },
                    borrowedCopies: { $sum: '$borrowed' }
                }
            }
        ]),
        Book.aggregate([
            {
                $project: {
                    category: { $ifNull: ['$tag_1st', '未分类'] },
                    copies: { $size: { $ifNull: ['$identifierList', []] } },
                    borrowed: { $size: { $ifNull: ['$borrowers', []] } }
                }
            },
            {
                $group: {
                    _id: '$category',
                    titleCount: { $sum: 1 },
                    totalCopies: { $sum: '$copies' },
                    borrowedCopies: { $sum: '$borrowed' }
                }
            },
            { $sort: { totalCopies: -1, titleCount: -1 } },
            {
                $project: {
                    _id: 0,
                    name: '$_id',
                    titleCount: 1,
                    totalCopies: 1,
                    borrowedCopies: 1
                }
            }
        ]),
        Book.aggregate([
            { $unwind: '$borrowers' },
            { $match: { 'borrowers.date': { $gte: trendStart } } },
            {
                $group: {
                    _id: {
                        $dateToString: {
                            format: '%Y-%m-%d',
                            date: '$borrowers.date',
                            timezone: '+08:00'
                        }
                    },
                    count: { $sum: 1 }
                }
            }
        ]),
        Book.aggregate([
            {
                $project: {
                    title: 1,
                    author: 1,
                    totalCopies: { $size: { $ifNull: ['$identifierList', []] } },
                    borrowedCount: { $size: { $ifNull: ['$borrowers', []] } }
                }
            },
            { $match: { borrowedCount: { $gt: 0 } } },
            { $sort: { borrowedCount: -1, title: 1 } },
            { $limit: 5 }
        ]),
        Book.aggregate([
            {
                $project: {
                    isbn: 1,
                    title: 1,
                    author: 1,
                    totalCopies: { $size: { $ifNull: ['$identifierList', []] } },
                    borrowedCount: { $size: { $ifNull: ['$borrowers', []] } }
                }
            },
            {
                $addFields: {
                    remaining: { $subtract: ['$totalCopies', '$borrowedCount'] }
                }
            },
            { $match: { remaining: { $lte: 0 } } },
            { $sort: { borrowedCount: -1, title: 1 } },
            { $limit: 10 }
        ]),
        Tag.aggregate([
            {
                $group: {
                    _id: null,
                    tag1stCount: { $sum: 1 },
                    tag2ndCount: { $sum: { $size: { $ifNull: ['$tags_2nd', []] } } }
                }
            }
        ]),
        User.countDocuments(),
        User.countDocuments({ 'borrowedBooks.0': { $exists: true } }),
        User.aggregate([
            {
                $project: {
                    _id: 0,
                    name: 1,
                    count: { $size: { $ifNull: ['$borrowedBooks', []] } }
                }
            },
            { $match: { count: { $gt: 0 } } },
            { $sort: { count: -1, name: 1 } },
            { $limit: 5 }
        ]),
        AiConversation.countDocuments(),
        AiMessage.countDocuments()
    ]);

    const bookSummary = bookSummaryAgg[0] || {
        bookTitleCount: 0,
        totalCopies: 0,
        borrowedCopies: 0
    };
    const tagSummary = tagAgg[0] || { tag1stCount: 0, tag2ndCount: 0 };
    const borrowRate = bookSummary.totalCopies > 0
        ? Number(((bookSummary.borrowedCopies / bookSummary.totalCopies) * 100).toFixed(1))
        : 0;

    const trendMap = new Map(borrowTrendAgg.map(item => [item._id, item.count]));
    const borrowTrend = Array.from({ length: days }, (_, idx) => {
        const dateStr = format(subDays(today, days - 1 - idx), 'yyyy-MM-dd');
        return {
            date: dateStr,
            count: trendMap.get(dateStr) || 0
        };
    });

    ctx.body = {
        code: 0,
        data: {
            overview: {
                bookTitleCount: bookSummary.bookTitleCount,
                totalCopies: bookSummary.totalCopies,
                borrowedCopies: bookSummary.borrowedCopies,
                borrowRate,
                tag1stCount: tagSummary.tag1stCount,
                tag2ndCount: tagSummary.tag2ndCount,
                userCount,
                activeBorrowerCount,
                aiConversationCount,
                aiMessageCount
            },
            categoryStats,
            borrowTrend,
            topBorrowedBooks,
            topBorrowers,
            lowStockBooks
        }
    };
};
