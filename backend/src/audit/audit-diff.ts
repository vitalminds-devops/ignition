import { isDeepStrictEqual } from 'node:util';
import type { Prisma } from '#src/generated/prisma/client.js';

export type AuditSnapshot = Record<string, Prisma.JsonValue | Date | undefined>;

type FieldChange = {
  from: Prisma.JsonValue;
  to: Prisma.JsonValue;
};

const personalFields = new Set([
  'birthdate',
  'dateofbirth',
  'contactnumber',
  'phonenumber',
  'licensenumber',
  'licensekey',
  'firstname',
  'ownerfirstname',
  'ownermiddlename',
  'ownerlastname',
  'middlename',
  'lastname',
  'email',
  'emailaddress',
  'address',
  'governmentid',
  'fullname',
  'ownername',
  'username',
]);

export function buildAuditDiff(
  before: AuditSnapshot = {},
  after: AuditSnapshot = {},
): Record<string, FieldChange> {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changes: [string, FieldChange][] = [];
  for (const name of names) {
    if (isSecretField(name)) continue;
    const from = normalize(
      Object.hasOwn(before, name) ? before[name] : undefined,
    );
    const to = normalize(Object.hasOwn(after, name) ? after[name] : undefined);
    if (!isDeepStrictEqual(from, to)) {
      changes.push([
        name,
        { from: sanitizeValue(from, name), to: sanitizeValue(to, name) },
      ]);
    }
  }
  return Object.fromEntries(changes);
}

export function sanitizeAuditRecord(record: AuditSnapshot): Prisma.JsonObject {
  return Object.fromEntries(
    Object.entries(record)
      .filter(([name, value]) => value !== undefined && !isSecretField(name))
      .map(([name, value]) => [name, sanitizeValue(normalize(value), name)]),
  );
}

function normalize(
  value: Prisma.JsonValue | Date | undefined,
): Prisma.JsonValue {
  return value instanceof Date ? value.toISOString() : (value ?? null);
}

function sanitizeValue(
  value: Prisma.JsonValue,
  name: string,
): Prisma.JsonValue {
  if (value === null) return null;
  if (personalFields.has(normalizeField(name))) {
    return maskPersonalValue(typeof value === 'string' ? value : '');
  }
  if (Array.isArray(value))
    return value.map((item) => sanitizeValue(item, name));
  if (typeof value === 'object') return sanitizeAuditRecord(value);
  return value;
}

export function maskPersonalValue(value: string): string {
  const text = Array.from(value);
  return text.length > 4 ? '••••' + text.slice(-4).join('') : '••••';
}

function normalizeField(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isSecretField(name: string): boolean {
  const key = normalizeField(name);
  return /password|token|secret|authorization|cookie|apikey|privatekey|license(front|back)|^otp$/.test(
    key,
  );
}
