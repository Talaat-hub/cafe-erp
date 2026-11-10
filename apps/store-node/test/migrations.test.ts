import type { Document } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { M0001_INIT } from '../src/infrastructure/migrations/0001-init.ts';
import { migrationChecksum, type Migration } from '../src/infrastructure/migrations/migration.ts';
import { MIGRATIONS, planMigrations } from '../src/infrastructure/migrations/runner.ts';
import { appRolePrivileges } from '../src/infrastructure/provisioning.ts';

const applied = (m: Migration) => ({ _id: m.id, checksum: migrationChecksum(m) });

function walk(node: unknown, visit: (n: Document) => void): void {
  if (node === null || typeof node !== 'object') return;
  visit(node);
  for (const v of Object.values(node)) walk(v, visit);
}

describe('migration plan (FND-003)', () => {
  it('an empty database gets every migration, in order', () => {
    expect(planMigrations(MIGRATIONS, []).map((m) => m.id)).toEqual(MIGRATIONS.map((m) => m.id));
  });

  it('an up-to-date database gets nothing', () => {
    expect(planMigrations(MIGRATIONS, MIGRATIONS.map(applied))).toEqual([]);
  });

  it('blocks startup with MIGRATION_CHECKSUM_MISMATCH when an applied migration changed', () => {
    const tampered = { _id: M0001_INIT.id, checksum: '0'.repeat(64) };
    expect(() => planMigrations(MIGRATIONS, [tampered])).toThrow(
      expect.objectContaining({ code: 'MIGRATION_CHECKSUM_MISMATCH' }),
    );
  });

  it('blocks startup when the database has a migration this build does not know', () => {
    const future = { _id: '209912312359_future', checksum: 'a'.repeat(64) };
    expect(() => planMigrations(MIGRATIONS, [...MIGRATIONS.map(applied), future])).toThrow(
      expect.objectContaining({ code: 'MIGRATION_CHECKSUM_MISMATCH' }),
    );
  });

  it('checksum is stable and covers every field of the migration', () => {
    expect(migrationChecksum(M0001_INIT)).toMatch(/^[0-9a-f]{64}$/);
    expect(migrationChecksum(structuredClone(M0001_INIT))).toBe(migrationChecksum(M0001_INIT));
    const edited = structuredClone(M0001_INIT);
    edited.collections[0]?.indexes.push({ name: 'x', key: { x: 1 } });
    expect(migrationChecksum(edited)).not.toBe(migrationChecksum(M0001_INIT));
  });

  it('ids are unique, sorted and follow YYYYMMDDHHMM_<slug> (04-DATA-MODEL §7.1)', () => {
    const ids = MIGRATIONS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
    for (const id of ids) expect(id).toMatch(/^\d{12}_[a-z0-9_]+$/);
  });
});

describe('migration 0001', () => {
  it('creates exactly schema_migrations, settings, audit_log and sequences', () => {
    expect(M0001_INIT.collections.map((c) => c.name).sort()).toEqual(
      ['audit_log', 'schema_migrations', 'sequences', 'settings'].sort(),
    );
  });

  it('every validator is strict: no additional properties, _id declared', () => {
    for (const c of M0001_INIT.collections) {
      const schema = (c.validator as { $jsonSchema: Document }).$jsonSchema;
      expect(schema['additionalProperties'], c.name).toBe(false);
      expect(Object.keys(schema['properties'] as Document), c.name).toContain('_id');
    }
  });

  it('declares no floating-point types anywhere (ADR-005)', () => {
    walk(M0001_INIT, (n) => {
      const t = n['bsonType'] as unknown;
      for (const type of Array.isArray(t) ? t : [t]) {
        expect(['double', 'decimal', 'number']).not.toContain(type);
      }
    });
  });

  it('the app role covers every collection and never updates or deletes audit_log', () => {
    const privileges = appRolePrivileges('cafe_erp') as {
      resource: { collection: string };
      actions: string[];
    }[];
    const byCollection = new Map(privileges.map((p) => [p.resource.collection, p.actions]));
    for (const c of MIGRATIONS.flatMap((m) => m.collections)) {
      expect(byCollection.has(c.name), c.name).toBe(true);
    }
    expect(byCollection.get('audit_log')).toEqual(['find', 'insert']);
    expect(byCollection.get('schema_migrations')).toEqual(['find']);
    for (const actions of byCollection.values()) expect(actions).not.toContain('remove');
  });
});
