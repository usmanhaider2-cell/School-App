export interface CatalogQueryResult {
  rows: Record<string, unknown>[];
}

export interface CatalogQueryClient {
  query(text: string): Promise<CatalogQueryResult>;
}

export class NonEmptyTestDatabaseError extends Error {}

const NON_DEFAULT_SCHEMAS_QUERY = `
  WITH active_temp_backends AS (
    SELECT backend.backend_id
    FROM pg_catalog.pg_stat_get_backend_idset() AS backend(backend_id)
    WHERE pg_catalog.pg_stat_get_backend_pid(backend.backend_id) IS NOT NULL
      AND pg_catalog.pg_stat_get_backend_dbid(backend.backend_id) = (
        SELECT db_catalog.oid
        FROM pg_catalog.pg_database AS db_catalog
        WHERE db_catalog.datname = pg_catalog.current_database()
      )
  ),
  genuine_temp_schemas AS (
    SELECT temp_schema.oid, temp_schema.nspname
    FROM pg_catalog.pg_namespace AS temp_schema
    JOIN active_temp_backends AS backend
      ON temp_schema.nspname = 'pg_temp_' || backend.backend_id::text
    WHERE temp_schema.nspowner = (
        SELECT system_schema.nspowner
        FROM pg_catalog.pg_namespace AS system_schema
        WHERE system_schema.nspname = 'pg_catalog'
      )
      AND EXISTS (
        SELECT 1
        FROM pg_catalog.pg_class AS temp_relation
        WHERE temp_relation.relnamespace = temp_schema.oid
          AND temp_relation.relpersistence = 't'
      )

    UNION
    SELECT temp_schema.oid, temp_schema.nspname
    FROM pg_catalog.pg_namespace AS temp_schema
    WHERE temp_schema.oid = pg_catalog.pg_my_temp_schema()
      AND temp_schema.nspowner = (
        SELECT system_schema.nspowner
        FROM pg_catalog.pg_namespace AS system_schema
        WHERE system_schema.nspname = 'pg_catalog'
      )
      AND EXISTS (
        SELECT 1
        FROM pg_catalog.pg_class AS temp_relation
        WHERE temp_relation.relnamespace = temp_schema.oid
          AND temp_relation.relpersistence = 't'
      )
  )
  SELECT candidate.nspname AS schema_name,
    (
      EXISTS (
        SELECT 1
        FROM genuine_temp_schemas AS temp_schema
        WHERE temp_schema.oid = candidate.oid
      )
      OR EXISTS (
        SELECT 1
        FROM genuine_temp_schemas AS temp_schema
        WHERE candidate.nspname =
          regexp_replace(temp_schema.nspname, '^pg_temp_', 'pg_toast_temp_')
      )
    ) AS is_genuine_temp
  FROM pg_catalog.pg_namespace AS candidate
  WHERE candidate.nspname NOT IN (
    'public',
    'pg_catalog',
    'information_schema',
    'pg_toast'
  )
`;

const PUBLIC_OBJECTS_QUERY = `
  SELECT object_kind
  FROM (
    SELECT 'relation'::text AS object_kind
    FROM pg_catalog.pg_class AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.relnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'routine'::text
    FROM pg_catalog.pg_proc AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.pronamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'type'::text
    FROM pg_catalog.pg_type AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.typnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'operator'::text
    FROM pg_catalog.pg_operator AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.oprnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'operator class'::text
    FROM pg_catalog.pg_opclass AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.opcnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'operator family'::text
    FROM pg_catalog.pg_opfamily AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.opfnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'collation'::text
    FROM pg_catalog.pg_collation AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.collnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'conversion'::text
    FROM pg_catalog.pg_conversion AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.connamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'text search object'::text
    FROM pg_catalog.pg_ts_config AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.cfgnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'text search object'::text
    FROM pg_catalog.pg_ts_dict AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.dictnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'text search object'::text
    FROM pg_catalog.pg_ts_parser AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.prsnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'text search object'::text
    FROM pg_catalog.pg_ts_template AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.tmplnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'extension'::text
    FROM pg_catalog.pg_extension AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.extnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'statistics object'::text
    FROM pg_catalog.pg_statistic_ext AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.stxnamespace
    WHERE ns.nspname = 'public'

    UNION ALL
    SELECT 'default privileges'::text
    FROM pg_catalog.pg_default_acl AS object
    JOIN pg_catalog.pg_namespace AS ns
      ON ns.oid = object.defaclnamespace
    WHERE ns.nspname = 'public'
  ) AS public_objects
`;

const PUBLIC_OBJECT_KINDS = new Set([
  'relation',
  'routine',
  'type',
  'operator',
  'operator class',
  'operator family',
  'collation',
  'conversion',
  'text search object',
  'extension',
  'statistics object',
  'default privileges',
]);

export async function assertTestDatabaseEmpty(
  client: CatalogQueryClient
): Promise<void> {
  const schemaResult = await client.query(NON_DEFAULT_SCHEMAS_QUERY);
  const unexpectedSchemas = schemaResult.rows.filter(
    (row) => row.is_genuine_temp !== true
  );
  if (unexpectedSchemas.length > 0) {
    throw new NonEmptyTestDatabaseError(
      `Refusing schema setup: school_app_test contains ${unexpectedSchemas.length} ` +
        'unverified non-default schema(s). No schema SQL was executed; ' +
        'use a fresh, dedicated test database.'
    );
  }

  const objectResult = await client.query(PUBLIC_OBJECTS_QUERY);

  const objectCounts = new Map<string, number>();
  for (const row of objectResult.rows) {
    const kind = typeof row.object_kind === 'string' &&
      PUBLIC_OBJECT_KINDS.has(row.object_kind)
      ? row.object_kind
      : 'other object';
    objectCounts.set(kind, (objectCounts.get(kind) || 0) + 1);
  }

  if (objectCounts.size > 0) {
    const summary = [...objectCounts.entries()]
      .map(([kind, count]) => `${kind} (${count})`)
      .join(', ');
    throw new NonEmptyTestDatabaseError(
      `Refusing schema setup: school_app_test contains public objects: ${summary}. ` +
        'No schema SQL was executed; use a fresh, dedicated test database.'
    );
  }
}
