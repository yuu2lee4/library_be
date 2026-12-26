import Tag from '../models/tag.js';

export const save = async ctx => {
    const payload = ctx.state.input?.body ?? ctx.request.body;
    const { _id: id, ...fields } = payload;

    if (id) {
        const tag = await Tag.findById(id);
        if (!tag) {
            ctx.body = { code: 101, msg: '未查询到分类!' };
            return;
        }
        Object.assign(tag, fields);
        await tag.save();
        ctx.body = { code: 0, data: true };
        return;
    }

    const existing = await Tag.findOne({ name: fields.name }).lean().exec();
    if (existing) {
        ctx.body = { code: 100, msg: '已存在相同的Tag！' };
        return;
    }

    const newTag = await Tag.create(fields);
    if (newTag) {
        ctx.body = { code: 0, data: true };
    }
};

export const get = async ctx => {
    const { id } = ctx.state.input?.params ?? ctx.params;
    const tag = await Tag.findById(id).lean().exec();
    if (!tag) {
        ctx.body = { code: 101, msg: '未查询到分类!' };
        return;
    }
    ctx.body = { code: 0, data: tag };
};

export const list = async ctx => {
    const query = ctx.state.input?.query ?? ctx.query;
    const filter = query.ids
        ? { _id: { $in: query.ids.split(',').filter(Boolean) } }
        : {};
    const tags = await Tag.find(filter).lean().exec();
    ctx.body = { code: 0, data: tags };
};

export const search = async ctx => {
    const query = ctx.state.input?.query ?? ctx.query;
    const pageSize = Number(query.pageSize) || 10;
    const page = Number(query.page) || 1;
    const skipNum = (page - 1) * pageSize;

    const [tags, total] = await Promise.all([
        Tag.find()
            .limit(pageSize)
            .skip(skipNum)
            .sort({ 'meta.updateAt': -1 })
            .lean()
            .exec(),
        Tag.countDocuments()
    ]);

    if (tags.length) {
        ctx.body = {
            code: 0,
            data: {
                results: tags,
                page,
                pageSize,
                total
            }
        };
    }
    else {
        ctx.body = { code: 101, msg: '未查询到分类!' };
    }
};

export const deleteOne = async ctx => {
    const { id } = ctx.state.input?.params ?? ctx.params;
    await Tag.deleteOne({ _id: id }).exec();
    ctx.body = { code: 0, data: true };
};

export const deleteMany = async ctx => {
    const { ids } = ctx.state.input?.query ?? ctx.query;
    const idList = ids.split(',').filter(Boolean);
    await Tag.deleteMany({ _id: { $in: idList } }).exec();
    ctx.body = { code: 0, data: true };
};
