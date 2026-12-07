"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// Creates the tables. Run with: npm run migrate
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const db_1 = require("../db");
async function main() {
    // Works from src/scripts (tsx) and from dist/scripts (compiled): both are two levels below the project root.
    const schemaPath = node_path_1.default.resolve(__dirname, '..', '..', 'sql', 'schema.sql');
    const sql = node_fs_1.default.readFileSync(schemaPath, 'utf8');
    await db_1.pool.query(sql);
    console.log('Database schema is up to date.');
}
main()
    .catch((err) => {
    console.error('Migration failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
})
    .finally(() => db_1.pool.end());
