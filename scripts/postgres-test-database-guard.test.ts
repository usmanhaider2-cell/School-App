import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertTestDatabaseEmpty,
  type CatalogQueryClient,
  type CatalogQueryResult,
} from './postgres-test-database-guard.ts';

class MockCatalogClient implements CatalogQueryClient {
  readonly queries: string[] = [];

  constructor(private readonly responses: CatalogQueryResult[]) {}

  async query(text: string): Promise<CatalogQueryResult> {
    this.queries.push(text);
    return this.responses.shift() ?? { rows: [] };
  }
}

function clientWithSchemas(
  schemas: Record<string, unknown>[],
  publicObjects: Record<string, unknown>[] = []
): MockCatalogClient {
  return new MockCatalogClient([
    { rows: schemas },
    { rows: publicObjects },
  ]);
}

test('allows an empty database and checks temp-schema verification catalogs', async () => {
  const client = clientWithSchemas([]);

  await assertTestDatabaseEmpty(client);

  assert.equal(client.queries.length, 2);
  assert.match(client.queries[0], /pg_catalog\.pg_namespace/);
  assert.match(client.queries[0], /pg_catalog\.pg_stat_get_backend_idset/);
  assert.match(client.queries[0], /pg_catalog\.pg_stat_get_backend_pid/);
  assert.match(client.queries[0], /pg_catalog\.pg_stat_get_backend_dbid/);
  assert.match(client.queries[0], /pg_catalog\.pg_my_temp_schema/);
  assert.match(client.queries[0], /relpersistence = 't'/);
  assert.ok(client.queries[0].includes(
    "temp_schema.nspname = 'pg_temp_' || backend.backend_id::text"
  ));
  assert.ok(client.queries[0].includes(
    "regexp_replace(temp_schema.nspname, '^pg_temp_', 'pg_toast_temp_')"
  ));
  assert.match(client.queries[0], /pg_temp_/);
  assert.match(client.queries[0], /pg_toast_temp_/);
});

test('allows a verified temporary schema and its corresponding toast schema', async () => {
  const client = clientWithSchemas([
    { schema_name: 'pg_temp_42', is_genuine_temp: true },
    { schema_name: 'pg_toast_temp_42', is_genuine_temp: true },
  ]);

  await assertTestDatabaseEmpty(client);
});

for (const schemaName of [
  'pg_temp_42',
  'pg_toast_temp_42',
  'user_created_schema',
]) {
  test(`refuses unverified schema ${schemaName}`, async () => {
    const client = clientWithSchemas([
      { schema_name: schemaName, is_genuine_temp: false },
    ]);

    await assert.rejects(
      () => assertTestDatabaseEmpty(client),
      (error: unknown) => {
        assert.match(String(error), /unverified non-default schema/);
        assert.doesNotMatch(String(error), new RegExp(schemaName));
        return true;
      }
    );
    assert.equal(client.queries.length, 1);
  });
}

test('refuses a temporary-looking schema when its verification result is inconclusive', async () => {
  const client = clientWithSchemas([
    { schema_name: 'pg_temp_42', is_genuine_temp: null },
  ]);

  await assert.rejects(
    () => assertTestDatabaseEmpty(client),
    /unverified non-default schema/
  );
});

test('refuses pre-existing public relations, routines, and types with sanitized details', async () => {
  const client = clientWithSchemas([], [
    { object_kind: 'relation' },
    { object_kind: 'routine' },
    { object_kind: 'type' },
  ]);

  await assert.rejects(
    () => assertTestDatabaseEmpty(client),
    /public objects: relation \(1\), routine \(1\), type \(1\)/
  );
});
