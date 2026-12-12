import { databaseOptions } from '../src/db/database.options';

describe(databaseOptions.name, () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.DATABASE_URL;
    delete process.env.RDS_CA_FILE;
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.clearAllMocks();
  });

  it('requires an explicit database URL', () => {
    expect(() => databaseOptions()).toThrow('DATABASE_URL is required');
  });

  it('uses the CA bundle and verifies TLS when configured for RDS', () => {
    process.env.DATABASE_URL = 'postgresql://example.invalid:5432/cheq';
    process.env.RDS_CA_FILE = __filename;
    expect(databaseOptions()).toEqual(expect.objectContaining({
      ssl: { ca: expect.stringContaining('import'), rejectUnauthorized: true },
      synchronize: false,
      migrationsRun: false,
    }));
  });
});
