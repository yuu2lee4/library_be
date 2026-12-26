import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildOpenApiSpec } from '../utils/openapi.js';

describe('OpenAPI spec generation from Zod schemas', () => {
    it('builds a valid OpenAPI 3.1 spec with request bodies and parameters', () => {
        const spec = buildOpenApiSpec();

        assert.equal(spec.openapi, '3.1.0');
        assert.ok(spec.paths['/user/login']?.post?.requestBody);
        assert.deepEqual(
            spec.paths['/user/login'].post.requestBody.content['application/json'].schema.required,
            ['name', 'password']
        );

        const searchParams = spec.paths['/book/search'].get.parameters;
        const pageParam = searchParams.find(item => item.name === 'page');
        assert.equal(pageParam.in, 'query');
        assert.equal(pageParam.required, false);
        assert.equal(pageParam.schema.default, 1);

        const bookByIdParams = spec.paths['/book/{id}'].get.parameters;
        assert.equal(bookByIdParams[0].in, 'path');
        assert.equal(bookByIdParams[0].required, true);
        assert.equal(spec.paths['/ai/chat'].post.security[0].sessionCookie.length, 0);
    });
});
