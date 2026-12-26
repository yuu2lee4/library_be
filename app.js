import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Koa from 'koa';
import bodyParser from '@koa/bodyparser';
import mongoose from 'mongoose';
import serve from 'koa-static';
import session from 'koa-session-minimal';
import MongoStore from '@naviocean/koa-generic-session-mongo';
import { koaSwagger } from 'koa2-swagger-ui';
import config from 'config';
import router from './routers/index.js';
import swagger from './routers/swagger.js';

const { dirname } = import.meta;

const getSessionKeys = () => {
    if (process.env.SESSION_KEYS) {
        return process.env.SESSION_KEYS.split(',').map(key => key.trim()).filter(Boolean);
    }
    if (config.has('session.keys')) {
        return config.get('session.keys');
    }
    return ['keys', 'keykeys'];
};

const errorHandler = async (ctx, next) => {
    try {
        await next();
    }
    catch (error) {
        console.error(error);
        ctx.status = error.status || 500;
        ctx.body = {
            code: ctx.status,
            msg: ctx.status === 500 ? '服务器内部错误' : error.message
        };
    }
};

export const createApp = ({ enableSessionStore = true } = {}) => {
    const app = new Koa();
    app.keys = getSessionKeys();

    app.use(errorHandler)
        .use(swagger.routes(), swagger.allowedMethods())
        .use(koaSwagger({
            routePrefix: '/swagger',
            swaggerOptions: {
                url: '/swagger/swagger.json'
            }
        }))
        .use(bodyParser())
        .use(serve(path.join(dirname, 'upload')))
        .use(serve(path.join(dirname, 'library_fe', 'dist')));

    if (enableSessionStore) {
        const databaseConfig = config.get('mongo');
        app.use(session({
            cookie: ctx => ({
                maxAge: ctx.session.pin ? 2 * 60 * 1000 : 24 * 60 * 60 * 1000,
                httpOnly: true,
                sameSite: 'lax'
            }),
            store: new MongoStore({
                url: databaseConfig.url
            })
        }));
    }

    app.use(router.routes())
        .use(router.allowedMethods());

    return app;
};

const start = async () => {
    const databaseConfig = config.get('mongo');
    const { url, port } = config.get('server');
    const app = createApp();

    try {
        await mongoose.connect(databaseConfig.url);
        console.log('database connected');

        const server = app.listen(port, () => {
            console.log(`app start : ${url}:${port}`);
        });

        const shutdown = async signal => {
            console.log(`received ${signal}, shutting down...`);
            await new Promise(resolve => server.close(resolve));
            await mongoose.disconnect();
            process.exit(0);
        };

        process.once('SIGINT', () => shutdown('SIGINT'));
        process.once('SIGTERM', () => shutdown('SIGTERM'));
    }
    catch (error) {
        console.error('database connection failed:', error);
        process.exit(1);
    }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    start();
}
