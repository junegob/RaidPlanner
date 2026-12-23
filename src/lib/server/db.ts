import pg from 'pg';

let pool: pg.Pool | undefined;

function getPool() {
	if (!pool) {
		if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
		pool = new pg.Pool({
			connectionString: process.env.DATABASE_URL,
			max: Number(process.env.DB_POOL_MAX ?? 5),
			connectionTimeoutMillis: 5000
		});
		pool.on('error', (e) => console.error('Database connection lost:', e.message));
	}
	return pool;
}

export type Query = <T = Record<string, unknown>>(text: string, values?: unknown[]) => Promise<T[]>;

export const query: Query = async (text, values) => (await getPool().query(text, values)).rows;

export async function transaction<T>(work: (query: Query) => Promise<T>): Promise<T> {
	const client = await getPool().connect();
	try {
		await client.query('BEGIN');
		const result = await work(async (text, values) => (await client.query(text, values)).rows);
		await client.query('COMMIT');
		return result;
	} catch (error) {
		await client.query('ROLLBACK').catch(() => {});
		throw error;
	} finally {
		client.release();
	}
}
