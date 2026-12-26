import mongoose from 'mongoose';

const { Schema } = mongoose;

const TagSchema = new Schema({
    name: {
        type: String,
        required: true,
        unique: true
    },
    tags_2nd: Array,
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

TagSchema.index({ 'meta.updateAt': -1 });

TagSchema.pre('save', function () {
    const now = Date.now();
    if (this.isNew) {
        this.meta.createAt = now;
        this.meta.updateAt = now;
    }
    else {
        this.meta.updateAt = now;
    }
});

export default mongoose.model('Tag', TagSchema);
