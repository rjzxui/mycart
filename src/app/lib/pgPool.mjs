
import pg from "pg";

const { Pool } = pg;

export async function createPgPool({ max = 10, connectionString = null } = {}) {
  const amplifyBackend = Boolean(
    process.env.AMPLIFY_BACKEND_BRANCH_ARN ||
    process.env.AMPLIFY_DATABASE_HOST ||
    process.env.AMPLIFY_BACKEND_URL
  );

  let configuration;
  let connector;

  if (amplifyBackend || process.env.PG_CONNECTION_MODE === "amplify") {
    const { createDatabaseConnector } = await import("@aws-amplifygen3/db-js");

    connector = createDatabaseConnector(
      process.env.AMPLIFY_BACKEND_URL
        ? { backendUrl: process.env.AMPLIFY_BACKEND_URL }
        : undefined
    );

    configuration = await connector.pgConfig();
  } else if (
    (connectionString || process.env.DATABASE_URL) &&
    process.env.PG_CONNECTION_MODE === "direct"
  ) {
    configuration = {
      connectionString: connectionString || process.env.DATABASE_URL,
    };
  } else {
    throw new Error(
      "Configure Amplify Gen 3 local run/deployment variables, or explicitly set PG_CONNECTION_MODE=direct with DATABASE_URL for standalone PostgreSQL."
    );
  }

  // Load the Supabase CA certificate when provided.
  const caCertificate = process.env.SUPABASE_CA_CERT
    ?.replace(/\\n/g, "\n")
    .trim();

  if (
    caCertificate &&
    (!caCertificate.includes("-----BEGIN CERTIFICATE-----") ||
      !caCertificate.includes("-----END CERTIFICATE-----"))
  ) {
    throw new Error("SUPABASE_CA_CERT is not a valid PEM certificate.");
  }

  const ssl =
    process.env.PGSSL === "disable"
      ? false
      : {
          rejectUnauthorized: true,
          ...(caCertificate ? { ca: caCertificate } : {}),
        };

  const pool = new Pool({
    ...configuration,
    ssl,
    ...(connector
      ? {
          password: async () => (await connector.pgConfig()).password,
        }
      : {}),
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    maxLifetimeSeconds: connector ? 3000 : undefined,
  });

  pool.on("error", (error) => {
    console.error("PostgreSQL pool error:", error);
  });

  return pool;
}
