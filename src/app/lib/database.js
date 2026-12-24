import { createPgPool } from "./pgPool.mjs";
let poolPromise;
let initPromise;

async function getPool() {
  if (!poolPromise) {
    poolPromise = createPgPool({ max: Number(process.env.PGPOOL_MAX || 10) })
      .catch((error) => { poolPromise = null; throw error; });
  }
  return poolPromise;
}

function normalizeSql(sql) {
  let index = 0;
  return String(sql).replace(/\?/g, () => `$${++index}`);
}

function createDatabaseClient(client) {
  return {
    async all(sql, params = []) {
      return (await client.query(normalizeSql(sql), params)).rows;
    },
    async get(sql, params = []) {
      return (await client.query(normalizeSql(sql), params)).rows[0];
    },
    async run(sql, params = []) {
      let statement = String(sql).trim();
      if (/^INSERT\s+INTO\s+data\s/i.test(statement) && !/\bRETURNING\b/i.test(statement)) {
        statement += " RETURNING transid AS id";
      } else if (/^INSERT\s+INTO\s+update_runs\s/i.test(statement) && !/\bRETURNING\b/i.test(statement)) {
        statement += " RETURNING id";
      }
      const result = await client.query(normalizeSql(statement), params);
      return { changes: result.rowCount, lastID: result.rows[0]?.id };
    },
    async exec(sql) {
      return client.query(sql);
    },
  };
}

export async function initializeDatabase() {
  if (!initPromise) {
    initPromise = (async () => {
      const databasePool = await getPool();
      await databasePool.query("SELECT 1");
      return createDatabaseClient(databasePool);
    })().catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  return initPromise;
}

export async function getDatabase() {
  return initializeDatabase();
}

export async function withTransaction(callback) {
  const client = await (await getPool()).connect();
  try {
    await client.query("BEGIN");
    const result = await callback(createDatabaseClient(client));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
