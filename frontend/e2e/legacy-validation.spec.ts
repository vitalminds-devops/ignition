import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ADMIN_SESSION, API, photo, seedDriver } from './driver-fixtures';
import { writeFixture } from './fixture-database';

test.use({ storageState: ADMIN_SESSION });

const edits = {
  drivers: 'UPDATE drivers SET birthdate = $2::date WHERE id = $1',
  'car-washes': 'UPDATE car_washes SET wash_date = $2::date WHERE id = $1',
  checklists:
    'UPDATE checklists SET started_at = $2::timestamptz WHERE id = $1',
  'fuel-entries':
    'UPDATE fuel_entries SET purchase_date = $2::date WHERE id = $1',
  'job-orders': 'UPDATE job_orders SET date_started = $2::date WHERE id = $1',
} as const;

async function setHistoricalDate(
  resource: keyof typeof edits,
  id: string,
  date: string,
) {
  expect(await writeFixture(edits[resource], [id, date])).toBe(1);
}

function manilaDay(offset: number) {
  return new Date(Date.now() + (8 + offset * 24) * 3_600_000)
    .toISOString()
    .slice(0, 10);
}

async function chooseDate(page: Page, label: string, day: string) {
  await page.getByRole('button', { name: label, exact: true }).click();
  const target = new Date(`${day}T00:00:00.000Z`);
  const month = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    timeZone: 'UTC',
  }).format(target);
  const calendar = page.getByRole('dialog', { name: `${label} calendar` });
  const number = target.getUTCDate();
  const year = target.getUTCFullYear();
  const date = calendar.getByRole('button', {
    name: new RegExp(`${month} ${number}(st|nd|rd|th), ${year}`),
  });
  if (!(await date.isVisible())) {
    await calendar
      .getByRole('combobox', { name: /year/i })
      .selectOption(String(year));
    await calendar
      .getByRole('combobox', { name: /month/i })
      .selectOption({ label: month });
  }
  await date.click();
}

function waitForEdit(page: Page, resource: keyof typeof edits, id: string) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      new URL(response.url()).pathname.endsWith(`/${resource}/${id}`),
    { timeout: 10_000 },
  );
}

for (const resource of [
  'drivers',
  'car-washes',
  'checklists',
  'fuel-entries',
  'job-orders',
] as const) {
  test(`keeps unrelated edits and repairs a legacy date in ${resource}`, async ({
    page,
    baseURL,
  }) => {
    test.slow();
    const driver = await seedDriver(baseURL, 'J11');
    const me = await page.request.get(`${API}/auth/me`);
    const {
      data: { csrfToken },
    } = (await me.json()) as { data: { csrfToken: string } };
    const headers = { 'X-CSRF-Token': csrfToken };
    const lookup = async (type: string) => {
      const response = await page.request.get(
        `${API}/lookups?type=${type}&isActive=true&pageSize=1`,
      );
      expect(response.status()).toBe(200);
      const { data } = (await response.json()) as { data: { id: string }[] };
      return data[0].id;
    };
    const upload = async (category: string) => {
      const response = await page.request.post(`${API}/files`, {
        headers,
        multipart: { category, file: photo('legacy.png') },
      });
      expect(response.status()).toBe(201);
      return ((await response.json()) as { data: { id: string } }).data.id;
    };

    const { vehicleId, driverId } = driver;
    const repairedDay = manilaDay(-1);
    const legacyDay = manilaDay(1);
    const common = { vehicleId, driverId };
    let seed: Record<string, unknown> = {};
    let editor: {
      path: string;
      date: string;
      button?: string;
      draft: string;
      field: string;
      saved: string;
      key: string;
    };
    let invariant: Record<string, unknown> = {};
    switch (resource) {
      case 'drivers':
        editor = {
          path: `/drivers/${driverId}`,
          date: 'Birthdate',
          button: 'Edit driver',
          draft: 'Legacy',
          field: 'First name',
          saved: 'firstName',
          key: 'birthdate',
        };
        break;
      case 'car-washes': {
        const photoFileId = await upload('CAR_WASH_PHOTO');
        seed = {
          ...common,
          washDate: repairedDay,
          location: 'Motorpool bay',
          photoFileId,
        };
        invariant = { location: seed.location, photo: { id: photoFileId } };
        editor = {
          path: '/car-washes',
          date: 'Wash date',
          button: 'Edit',
          draft: 'Kept the wash photo',
          field: 'Notes',
          saved: 'notes',
          key: 'washDate',
        };
        break;
      }
      case 'checklists': {
        const odometerInPhotoId = await upload('ODOMETER_PHOTO');
        const site = await lookup('SITE_AREA');
        seed = {
          ...common,
          startedAt: `${repairedDay}T01:04:00.000Z`,
          originSiteId: site,
          destinationSiteId: site,
          odometerIn: '1200.5',
          odometerInPhotoId,
          remarks: 'Original checklist',
          inspection: Object.fromEntries(
            [
              'brakes',
              'lights',
              'oil',
              'water',
              'battery',
              'air',
              'gas',
              'engine',
              'tires',
              'tools',
              'self',
            ].map((item) => [item, 'GOOD']),
          ),
        };
        invariant = {
          odometerIn: seed.odometerIn,
          odometerInPhoto: { id: odometerInPhotoId },
        };
        editor = {
          path: '/checklists',
          date: 'Date',
          button: 'Edit',
          draft: 'Kept the odometer photo',
          field: 'Remarks',
          saved: 'remarks',
          key: 'startedAt',
        };
        break;
      }
      case 'fuel-entries':
        seed = {
          ...common,
          purchaseDate: repairedDay,
          consumerType: 'VEHICLE',
          odometer: '1200.5',
          poNumber: `PO ${driver.plateNumber}`,
          poAmount: '1000.00',
          actualAmount: '1000.00',
          liters: '20.000',
          fuelStationId: await lookup('FUEL_STATION'),
          departmentId: await lookup('DEPARTMENT'),
          siteAreaId: await lookup('SITE_AREA'),
        };
        invariant = { poNumber: seed.poNumber, odometer: seed.odometer };
        editor = {
          path: '/fuel',
          date: 'Purchase date',
          button: 'Edit',
          draft: 'Kept the original purchase',
          field: 'Note',
          saved: 'note',
          key: 'purchaseDate',
        };
        break;
      case 'job-orders':
        seed = {
          ...common,
          dateRequested: repairedDay,
          serviceType: 'MAINTENANCE',
          complaint: 'Legacy date inspection',
        };
        invariant = { complaint: seed.complaint, dateRequested: repairedDay };
        editor = {
          path: '/job-orders',
          date: 'Date started (optional)',
          draft: 'Kept the order details',
          field: 'Remarks',
          saved: 'remarks',
          key: 'dateStarted',
        };
        break;
    }

    let id = driverId;
    if (resource !== 'drivers') {
      const created = await page.request.post(`${API}/${resource}`, {
        headers,
        data: seed,
      });
      expect(
        created.status(),
        `${resource} fixture: ${await created.text()}`,
      ).toBe(201);
      id = ((await created.json()) as { data: { id: string } }).data.id;
    } else {
      const detail = await page.request.get(`${API}/drivers/${id}`);
      expect(detail.status()).toBe(200);
      const { data } = (await detail.json()) as {
        data: Record<string, unknown>;
      };
      invariant = {
        licenseFront: data.licenseFront,
        licenseBack: data.licenseBack,
        lastName: data.lastName,
      };
    }

    const legacy =
      resource === 'checklists' ? `${legacyDay}T01:04:00.000Z` : legacyDay;
    const repaired =
      resource === 'checklists' ? `${repairedDay}T01:04:00.000Z` : repairedDay;
    await setHistoricalDate(resource, id, legacy);
    const edit = async () => {
      const path =
        resource === 'drivers' ? editor.path : `${editor.path}/${id}`;
      await page.goto(editor.button ? path : `${path}/edit`);
      if (editor.button)
        await page
          .getByRole('button', { name: editor.button, exact: true })
          .click();
    };
    const save = async () => {
      const edited = waitForEdit(page, resource, id);
      await page
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      const response = await edited;
      expect(response.status()).toBe(200);
      // A page editor returns to the record; the next goto would abort that navigation in Firefox (#303).
      if (!editor.button)
        await expect(page).toHaveURL(new RegExp(`${editor.path}/${id}$`));
      return response;
    };

    await edit();
    await page
      .getByLabel(new RegExp(`^${editor.field}\\b`))
      .fill(editor.draft, { timeout: 10_000 });
    const unrelated = await save();
    expect(unrelated.request().postDataJSON()).not.toHaveProperty(editor.key);
    expect(await unrelated.json()).toMatchObject({
      data: {
        ...invariant,
        [editor.key]: legacy,
        [editor.saved]: editor.draft,
      },
    });

    await edit();
    await chooseDate(page, editor.date, repairedDay);
    const corrected = await save();
    expect(corrected.request().postDataJSON()).toEqual(
      expect.objectContaining({ [editor.key]: repaired }),
    );
    expect(await corrected.json()).toMatchObject({
      data: {
        ...invariant,
        [editor.key]: repaired,
        [editor.saved]: editor.draft,
      },
    });
  });
}
