import mysql, {
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from 'mysql2/promise';
import './config.js';
export const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'menerimainfo',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'menerimainfo',
  connectionLimit: 5,
  timezone: 'Z',
  dateStrings: true,
  multipleStatements: false,
});
export async function rows<T = Record<string, any>>(
  sql: string,
  values: any[] = [],
  cx: PoolConnection | typeof pool = pool,
): Promise<T[]> {
  const [result] = await cx.execute<RowDataPacket[]>(sql, values);
  return result as T[];
}
export async function run(
  sql: string,
  values: any[] = [],
  cx: PoolConnection | typeof pool = pool,
) {
  const [result] = await cx.execute<ResultSetHeader>(sql, values);
  return result;
}
export async function transaction<T>(fn: (cx: PoolConnection) => Promise<T>): Promise<T> {
  const cx = await pool.getConnection();
  try {
    await cx.beginTransaction();
    const r = await fn(cx);
    await cx.commit();
    return r;
  } catch (e) {
    await cx.rollback();
    throw e;
  } finally {
    cx.release();
  }
}
export const json = (v: any) => (typeof v === 'string' ? JSON.parse(v) : v);
