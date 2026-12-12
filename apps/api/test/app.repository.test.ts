import { Pool } from 'pg';
import { AppRepository } from '../src/app.repository';

jest.mock('pg');

describe(AppRepository.name, () => {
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
    expect(() => new AppRepository()).toThrow('DATABASE_URL is required');
  });

  it('uses the CA bundle and verifies TLS when configured for RDS', () => {
    process.env.DATABASE_URL = 'postgresql://example.invalid:5432/cheq';
    process.env.RDS_CA_FILE = __filename;
    new AppRepository();
    expect(Pool).toHaveBeenCalledWith(expect.objectContaining({
      ssl: { ca: expect.stringContaining('import'), rejectUnauthorized: true },
    }));
  });
});
