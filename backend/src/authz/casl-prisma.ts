import type { Ability, ForcedSubject } from '@casl/ability';
import type { PrismaQueryFactory } from '@casl/prisma/runtime';
import type { Action } from './actions.js';
import type { ReportType, SubjectName } from './subjects.js';
import type { Prisma } from '#src/generated/prisma/client.js';

export {
  accessibleBy,
  createCaslExtension,
  createPrismaAbility,
} from '@casl/prisma/runtime';

// These conditions are available before their Prisma models are implemented.
type PendingWhere = {
  Vehicle: { id?: string };
  Checklist: { driverId?: string; status?: 'OPEN' };
  CarWash: { driverId?: string };
  JobOrder: { submittedById?: string };
  Report: { type?: { in: ReportType[] } };
};
type AuthorizationTypeMap = {
  model: Prisma.TypeMap['model'] & {
    [Name in keyof PendingWhere]: {
      operations: { findFirst: { args: { where?: PendingWhere[Name] } } };
    };
  };
};

export type AppSubjects =
  | SubjectName
  | {
      [Name in SubjectName]: Record<string, unknown> & ForcedSubject<Name>;
    }[SubjectName];
export type AppAbility = Ability<
  [Action, AppSubjects],
  PrismaQueryFactory<AuthorizationTypeMap>
>;
