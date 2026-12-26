import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { publicUser } from '../controllers/user.js';
import { hashPassword, needsPasswordRehash, verifyPassword } from '../models/user.js';
import { escapeLdapFilterValue } from '../utils/ldap.js';

describe('user response sanitization', () => {
    it('removes the password hash from a Mongoose-like document', () => {
        const user = {
            toObject() {
                return {
                    _id: 'user-id',
                    name: 'reader@example.com',
                    password: 'password-hash'
                };
            }
        };

        assert.deepEqual(publicUser(user), {
            _id: 'user-id',
            name: 'reader@example.com'
        });
    });
});

describe('password hashing and legacy migration', () => {
    it('hashes with per-user scrypt salt and verifies correctly', async () => {
        const hash1 = await hashPassword('secret123');
        const hash2 = await hashPassword('secret123');

        assert.notEqual(hash1, hash2);
        assert.equal(needsPasswordRehash(hash1), false);
        assert.equal(await verifyPassword('secret123', hash1), true);
        assert.equal(await verifyPassword('wrong123', hash1), false);
    });

    it('verifies legacy PBKDF2 hashes and flags them for rehash', async () => {
        const legacyHash = pbkdf2Sync('secret123', 'library', 5000, 64, 'sha512').toString('hex');

        assert.equal(needsPasswordRehash(legacyHash), true);
        assert.equal(await verifyPassword('secret123', legacyHash), true);
        assert.equal(await verifyPassword('wrong123', legacyHash), false);
    });
});

describe('ldap filter escaping', () => {
    it('escapes RFC 4515 special characters', () => {
        assert.equal(
            escapeLdapFilterValue('user*(admin)\\\0'),
            'user\\2a\\28admin\\29\\5c\\00'
        );
    });
});
