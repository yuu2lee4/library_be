import mongoose from 'mongoose';

const { Schema } = mongoose;

const SessionSchema = new Schema({
    _id: {
        type: String,
        required: true
    },
    data: {
        type: Schema.Types.Mixed,
        default: {}
    },
    expireAt: {
        type: Date,
        required: true
    }
}, { versionKey: false });

SessionSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('Session', SessionSchema);
