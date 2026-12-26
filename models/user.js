import mongoose from 'mongoose';
import { pbkdf2, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const pbkdf2Async = promisify(pbkdf2);
const scryptAsync = promisify(scrypt);

const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;
const LEGACY_CRYPTO_SALT = 'library';
const SCRYPT_PREFIX = 'scrypt$';

export const hashPassword = async password => {
    const salt = randomBytes(16).toString('hex');
    const derivedKey = await scryptAsync(password, salt, 64);
    return `${SCRYPT_PREFIX}${salt}$${derivedKey.toString('hex')}`;
};

export const verifyPassword = async (password, storedHash) => {
    if (!storedHash || typeof storedHash !== 'string') return false;

    if (storedHash.startsWith(SCRYPT_PREFIX)) {
        const [, salt, hashHex] = storedHash.split('$');
        if (!salt || !hashHex) return false;
        const derivedKey = await scryptAsync(password, salt, 64);
        const expected = Buffer.from(hashHex, 'hex');
        return derivedKey.length === expected.length && timingSafeEqual(derivedKey, expected);
    }

    const derivedKey = await pbkdf2Async(password, LEGACY_CRYPTO_SALT, 5000, 64, 'sha512');
    const expected = Buffer.from(storedHash, 'hex');
    return derivedKey.length === expected.length && timingSafeEqual(derivedKey, expected);
};

export const needsPasswordRehash = storedHash => !storedHash?.startsWith(SCRYPT_PREFIX);

const borrowedBooksSchema = new Schema({
    id: ObjectId,
    identifier: String,
    date: {
        type: Date,
        default: Date.now
    }
}, { _id: false, autoIndex: false });

const UserSchema = new Schema({
    name: {
        unique: true,
        required: true,
        type: String
    },
    password: String,
    // 0: normal user
    // 1: verified user
    // 2: professional user
    // >10: admin
    // >50: super admin
    role: {
        type: Number,
        default: 0
    },
    borrowedBooks: [borrowedBooksSchema],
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

UserSchema.pre('save', async function () {
    const now = Date.now();
    if (this.isNew) {
        this.meta.createAt = now;
        this.meta.updateAt = now;
    }
    else {
        this.meta.updateAt = now;
    }

    if (this.isModified('password') && this.password) {
        this.password = await hashPassword(this.password);
    }
});

UserSchema.methods = {
    async comparePassword(plainPassword) {
        return verifyPassword(plainPassword, this.password);
    }
};

export default mongoose.model('User', UserSchema);
