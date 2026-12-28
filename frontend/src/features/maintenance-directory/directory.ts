import { z } from 'zod';

export const directories = {
  vendors: {
    title: 'Vendors',
    singular: 'vendor',
    subject: 'Vendor',
    sort: 'name',
  },
  mechanics: {
    title: 'Mechanics',
    singular: 'mechanic',
    subject: 'Mechanic',
    sort: 'lastName',
  },
} as const;

export type Directory = keyof typeof directories;
export type SortColumn = 'name' | 'lastName' | 'code';
export const pageSizes = [10, 20, 50, 100] as const;

interface RecordBase {
  id: string;
  contactNumber: string | null;
  address: string | null;
  isActive: boolean;
}

export type DirectoryRecord = RecordBase &
  (
    | { name: string; code: string }
    | { firstName: string; middleName: string | null; lastName: string }
  );

export function recordName(record: DirectoryRecord): string {
  if ('name' in record) return record.name;
  return [record.firstName, record.middleName, record.lastName]
    .filter(Boolean)
    .join(' ');
}

export function directoryQuery(
  directory: Directory,
  input: URLSearchParams,
): URLSearchParams {
  const query = new URLSearchParams();
  const q = input.get('q')?.trim();
  if (q) query.set('q', q);
  const status = input.get('isActive');
  if (status !== 'all')
    query.set('isActive', status === 'false' ? 'false' : 'true');
  const sort = input.get('sort');
  if (
    sort &&
    (directory === 'vendors'
      ? /^(name|code):(asc|desc)$/
      : /^lastName:(asc|desc)$/
    ).test(sort)
  ) {
    query.set('sort', sort);
  }
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const size = pageSizes.find(
    (candidate) => String(candidate) === input.get('pageSize'),
  );
  if (size && size !== 20) query.set('pageSize', String(size));
  return query;
}

const formFields = z.object({
  name: z.string().trim().max(150),
  firstName: z.string().trim().max(100),
  lastName: z.string().trim().max(100),
  middleName: z.string().trim().max(100),
  contactNumber: z
    .string()
    .trim()
    .regex(/^(?:09\d{9}|\+639\d{9})?$/, 'Enter 09XXXXXXXXX or +639XXXXXXXXX.'),
  address: z.string().trim().max(255),
  isActive: z.boolean(),
});

export type FormValues = z.infer<typeof formFields>;

export function formSchema(directory: Directory) {
  return formFields.superRefine((values, ctx) => {
    const required =
      directory === 'vendors'
        ? (['name'] as const)
        : (['firstName', 'lastName'] as const);
    for (const field of required) {
      if (!values[field])
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: 'This field is required.',
        });
    }
  });
}

export function formValues(record?: DirectoryRecord): FormValues {
  const vendor = record && 'name' in record ? record : undefined;
  const mechanic = record && 'firstName' in record ? record : undefined;
  return {
    name: vendor?.name ?? '',
    firstName: mechanic?.firstName ?? '',
    middleName: mechanic?.middleName ?? '',
    lastName: mechanic?.lastName ?? '',
    contactNumber: record?.contactNumber ?? '',
    address: record?.address ?? '',
    isActive: record?.isActive ?? true,
  };
}

/** The request body: every field on create, only the changed ones on edit. */
export function saveBody(
  directory: Directory,
  values: FormValues,
  dirtyFields?: Partial<Record<keyof FormValues, boolean>>,
): Record<string, unknown> {
  const common = {
    contactNumber: values.contactNumber || null,
    address: values.address || null,
  };
  const body =
    directory === 'vendors'
      ? { ...common, name: values.name }
      : {
          ...common,
          firstName: values.firstName,
          middleName: values.middleName || null,
          lastName: values.lastName,
        };
  if (!dirtyFields) return body;
  return Object.fromEntries(
    Object.entries({ ...body, isActive: values.isActive }).filter(
      ([key]) => dirtyFields[key as keyof FormValues],
    ),
  );
}
