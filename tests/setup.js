process.env.DATABASE_URL ||= "postgresql://qaryati:qaryati@localhost:5433/qaryati_test?schema=public";
process.env.JWT_SECRET ||= "test-secret-value-that-has-at-least-32-characters";
process.env.JWT_EXPIRES_IN ||= "2h";
