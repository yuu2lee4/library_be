import Router from '@koa/router';
import { buildOpenApiSpec } from '../utils/openapi.js';

const router = new Router();
const swaggerSpec = buildOpenApiSpec();

const scalarHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>鲲鹏图书借阅系统 API 文档</title>
</head>
<body>
  <script id="api-reference" data-url="/swagger/swagger.json"></script>
  <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
</body>
</html>`;

const sendSpec = ctx => {
    ctx.type = 'application/json';
    ctx.body = swaggerSpec;
};

const sendDocs = ctx => {
    ctx.type = 'text/html; charset=utf-8';
    ctx.body = scalarHtml;
};

router.get('/swagger/swagger.json', sendSpec);
router.get('/openapi.json', sendSpec);
router.get('/swagger', sendDocs);
router.get('/docs', sendDocs);

export { swaggerSpec };
export default router;
