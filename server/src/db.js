import mysql from 'mysql2/promise';

export const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'beefit_gym',
  connectionLimit: 10,
  dateStrings: true, // keep DATE/DATETIME as 'YYYY-MM-DD[ HH:MM:SS]' (no timezone shifting)
  decimalNumbers: true,
});

// XAMPP ships a non-strict sql_mode; strict mode makes bad input fail instead of being silently truncated.
pool.pool.on('connection', (conn) => {
  conn.query("SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'");
});

export async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

/**
 * CALL a stored procedure that has OUT parameters and return them.
 * Example: callWithOut('txn_place_order', [memberId, json], ['order_id'])  ->  { order_id: 14 }
 * Uses one connection so the @session variables survive between the two statements.
 */
export async function callWithOut(procedure, inParams, outNames) {
  const conn = await pool.getConnection();
  try {
    const outVars = outNames.map((n) => `@out_${n}`);
    const placeholders = [...inParams.map(() => '?'), ...outVars].join(', ');
    await conn.query(`CALL ${procedure}(${placeholders})`, inParams);
    const [[row]] = await conn.query(`SELECT ${outVars.map((v, i) => `${v} AS ${outNames[i]}`).join(', ')}`);
    return row;
  } finally {
    conn.release();
  }
}
