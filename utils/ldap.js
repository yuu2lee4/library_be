import { Client } from 'ldapts';

export const escapeLdapFilterValue = value => String(value).replace(/[\\*()\0]/g, char => {
    const hex = char.charCodeAt(0).toString(16).padStart(2, '0');
    return `\\${hex}`;
});

export const ldapQuery = async (username, password, ldapLogin = {}) => {
    const client = new Client({
        url: ldapLogin.server,
        timeout: ldapLogin.timeoutMs || 10_000,
        connectTimeout: ldapLogin.connectTimeoutMs || 10_000
    });

    try {
        await client.bind(ldapLogin.baseDn, ldapLogin.bindPassword);

        const safeUsername = escapeLdapFilterValue(username);
        const { searchEntries } = await client.search(ldapLogin.searchDn, {
            filter: `(${ldapLogin.searchStandard}=${safeUsername})`,
            scope: 'sub'
        });

        if (searchEntries.length === 0) {
            throw new Error('用户名不存在');
        }

        const userDn = searchEntries[0].dn;
        try {
            await client.bind(userDn, password);
        }
        catch (error) {
            throw new Error(`用户名或密码不正确: ${error.message}`, { cause: error });
        }

        return {
            type: true,
            message: '验证成功'
        };
    }
    finally {
        await client.unbind().catch(() => {});
    }
};
