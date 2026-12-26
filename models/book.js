import mongoose from 'mongoose';

const { Schema } = mongoose;

const borrowerSchema = new Schema({
    name: String,
    identifier: String,
    date: {
        type: Date,
        default: Date.now
    }
}, { _id: false, autoIndex: false });

const BookSchema = new Schema({
    isbn: {
        type: String,
        required: true,
        unique: true
    },
    detailURL: String,
    title: String,
    author: String,
    identifierList: [String],
    image: String,
    summary: String,
    tag_1st: String,
    tag_2nd: String,
    borrowers: [borrowerSchema],
    meta: {
        createAt: {
            type: Date,
            default: Date.now
        },
        updateAt: {
            type: Date,
            default: Date.now
        }
    }
});

BookSchema.index({ 'meta.updateAt': -1 });

BookSchema.pre('save', function () {
    const now = Date.now();
    if (this.isNew) {
        this.meta.createAt = now;
        this.meta.updateAt = now;
    }
    else {
        this.meta.updateAt = now;
    }
});

export default mongoose.model('Book', BookSchema);
