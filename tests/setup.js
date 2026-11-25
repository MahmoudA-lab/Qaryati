process.env.DATABASE_URL ||= "postgresql://qaryati:qaryati@localhost:5433/qaryati_test?schema=public";
process.env.JWT_SECRET ||= "test-secret-value-that-has-at-least-32-characters";
process.env.JWT_EXPIRES_IN ||= "2h";

const databaseUrl = new URL(process.env.DATABASE_URL);

if (databaseUrl.pathname !== '/qaryati_test') {
  throw new Error(
    'TEST DATABASE SAFETY ERROR: Tests must run against qaryati_test only.'
  );
}

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must contain at least 32 characters.');
}
