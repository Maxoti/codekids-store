"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pool = void 0;
exports.query = query;
exports.withTransaction = withTransaction;
const pg_1 = require("pg");
const config_1 = require("./config");
const ssl = config_1.config.db.ssl ? { rejectUnauthorized: false } : false;
const poolConfig = config_1.config.db.url
    ? { connectionString: config_1.config.db.url, ssl, max: 5 }
    : {
        host: config_1.config.db.host,
        port: config_1.config.db.port,
        database: config_1.config.db.name,
        user: config_1.config.db.user,
        password: config_1.config.db.password,
        ssl,
        max: 5, // shared hosting has low connection limits
    };
exports.pool = new pg_1.Pool(poolConfig);
exports.pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL error:', err.message);
});
function query(text, params) {
    return exports.pool.query(text, params);
}
async function withTransaction(work) {
    const client = await exports.pool.connect();
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    }
    catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
    }
    finally {
        client.release();
    }
}
