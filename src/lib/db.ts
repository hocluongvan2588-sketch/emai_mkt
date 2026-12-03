import { Pool, QueryResultRow } from 'pg';

const globalForPg = globalThis as unknown as { pgPool?: Pool };

function normalizeDatabaseUrl(rawUrl: string): {
  connectionString: string;
  hasExplicitSslConfig: boolean;
} {
  try {
    const parsed = new URL(rawUrl);
    const sslMode = parsed.searchParams.get('sslmode');
    const useLibpqCompat = parsed.searchParams.get('uselibpqcompat') === 'true';

    if (
      !useLibpqCompat &&
      (sslMode === 'prefer' || sslMode === 'require' || sslMode === 'verify-ca')
    ) {
      parsed.searchParams.set('sslmode', 'verify-full');
    }

    const hasExplicitSslConfig = Boolean(
      parsed.searchParams.get('sslmode') ||
        parsed.searchParams.has('ssl') ||
        parsed.searchParams.has('sslcert') ||
        parsed.searchParams.has('sslkey') ||
        parsed.searchParams.has('sslrootcert')
    );

    return {
      connectionString: parsed.toString(),
      hasExplicitSslConfig,
    };
  } catch {
    return {
      connectionString: rawUrl,
      hasExplicitSslConfig: false,
    };
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getPool(): Pool | null {
  if (!process.env.DATABASE_URL) return null;

  if (!globalForPg.pgPool) {
    const { connectionString, hasExplicitSslConfig } = normalizeDatabaseUrl(
      process.env.DATABASE_URL
    );

    globalForPg.pgPool = new Pool({
      connectionString,
      ...(hasExplicitSslConfig ? {} : { ssl: { rejectUnauthorized: false } }),
      max: 10,
    });
  }
  return globalForPg.pgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<T[]> {
  const pool = getPool();
  if (!pool) return [];
  const res = await pool.query<T>(text, params);
  return res.rows;
}

export async function ensureAuthTable(): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.vexim_users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text NOT NULL UNIQUE,
      full_name text NOT NULL,
      password_hash text NOT NULL,
      role text NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'operator')),
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}
