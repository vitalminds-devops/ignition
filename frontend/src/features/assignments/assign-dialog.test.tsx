// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { filterPastSelectedOption, setupRadixDom } from '@/test/radix';
import type { Assignment } from './api';
import { AssignDialog } from './assign-dialog';
import { ReleaseDialog } from './release-dialog';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const current: Assignment = {
  id: 'assignment-old',
  driver: { id: 'driver-1', name: 'Juan D. Cruz' },
  vehicle: {
    id: 'vehicle-old',
    plateNumber: 'OLD 111',
    brand: 'Isuzu',
    model: 'D-Max',
  },
  startedAt: '2026-11-01T01:00:00.000Z',
  startedBy: { id: 'user-1', name: 'Fleet Officer' },
  endedAt: null,
  endedBy: null,
  endReason: null,
};
const freeVehicle = {
  id: 'vehicle-new',
  ownership: 'COMPANY',
  plateNumber: 'NEW 222',
  brand: 'Toyota',
  model: 'Hilux',
  currentDriver: null,
};
const request = vi.fn();
const list = vi.fn();

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function page(data: unknown[]) {
  return {
    data,
    meta: { page: 1, pageSize: 100, totalItems: data.length, totalPages: 1 },
  };
}

/** The driver has `current`; NEW 222 is free. */
function mockApi(
  driverCurrent: Assignment | null = current,
  vehicleOnPageTwo = false,
): void {
  list.mockImplementation((path: string) => {
    if (path.startsWith('/vehicles')) {
      if (vehicleOnPageTwo) {
        const number = new URLSearchParams(path.split('?')[1]).has('page')
          ? 2
          : 1;
        const result = page(number === 1 ? [] : [freeVehicle]);
        return Promise.resolve({
          ...result,
          meta: { ...result.meta, page: number, totalPages: 2 },
        });
      }
      return Promise.resolve(page([freeVehicle]));
    }
    if (path.includes('driverId=driver-1'))
      return Promise.resolve(page(driverCurrent ? [driverCurrent] : []));
    return Promise.resolve(page([]));
  });
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
}

function showFromDriverPage(): void {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AssignDialog
        csrfToken="csrf"
        driver={{ id: 'driver-1', label: 'Juan D. Cruz' }}
        title="Transfer driver"
        trigger={<Button>Transfer</Button>}
      />
    </QueryClientProvider>,
  );
}

async function pickVehicleAndSave(note?: string): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name: 'Transfer' }));
  const dialog = await screen.findByRole('dialog', { name: 'Transfer driver' });
  await userEvent.click(
    within(dialog).getByRole('button', { name: /^Vehicle/ }),
  );
  await userEvent.click(
    await screen.findByRole('option', { name: 'NEW 222 · Toyota Hilux' }),
  );
  await within(dialog).findByText('This transfers Juan D. Cruz from OLD 111.');
  if (note) await userEvent.type(within(dialog).getByLabelText(/Note/), note);
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Transfer driver' }),
  );
  return dialog;
}

it.each(['assign', 'release'] as const)(
  'shows a note field error and preserves the draft on %s',
  async (action) => {
    mockApi();
    request.mockRejectedValueOnce(
      new ApiError(400, {
        code: 'VALIDATION_FAILED',
        message: 'Some fields are invalid.',
        details: [
          { field: 'note', message: 'Correct the note and try again.' },
        ],
      }),
    );
    const draft = 'Morning route';
    let dialog: HTMLElement;
    if (action === 'assign') {
      showFromDriverPage();
      dialog = await pickVehicleAndSave(draft);
    } else {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <ReleaseDialog
            assignment={current}
            csrfToken="csrf"
            open
            onOpenChange={vi.fn()}
          />
        </QueryClientProvider>,
      );
      dialog = await screen.findByRole('alertdialog', {
        name: /^Release Juan/,
      });
      await userEvent.type(within(dialog).getByLabelText(/Note/), draft);
      await userEvent.click(
        within(dialog).getByRole('button', { name: 'Release driver' }),
      );
    }
    const note = within(dialog).getByLabelText(/Note/);
    expect(
      await within(dialog).findByText('Correct the note and try again.'),
    ).toBeVisible();
    expect(note).toHaveValue(draft);
    expect(note).toHaveAttribute('maxlength', '500');
    expect(note).toHaveAccessibleDescription('Correct the note and try again.');
  },
);

it('sends the current assignment ids it loaded and says it is a transfer (AC-26.2, AC-26.4)', async () => {
  mockApi(current, true);
  request.mockResolvedValueOnce({ ...current, id: 'assignment-new' });
  showFromDriverPage();
  await pickVehicleAndSave();
  expect(request).toHaveBeenCalledWith('/assignments', {
    method: 'POST',
    csrfToken: 'csrf',
    json: {
      driverId: 'driver-1',
      vehicleId: 'vehicle-new',
      expectedDriverAssignmentId: 'assignment-old',
      expectedVehicleAssignmentId: null,
      note: null,
    },
  });
});

it('keeps an eligible page-two driver and vehicle after searching past both selections', async () => {
  mockApi(null, true);
  const fallback = list.getMockImplementation()!;
  list.mockImplementation((path: string) => {
    if (!path.startsWith('/drivers')) return fallback(path);
    const number = path.includes('page=2') ? 2 : 1;
    return Promise.resolve({
      data:
        number === 2
          ? [
              {
                id: 'driver-1',
                firstName: 'Juan',
                lastName: 'Cruz',
                middleName: null,
                isActive: true,
              },
            ]
          : [],
      meta: { page: number, totalPages: 2 },
    });
  });
  request.mockResolvedValueOnce(current);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AssignDialog
        csrfToken="csrf"
        trigger={<Button>Open assignment</Button>}
      />
    </QueryClientProvider>,
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'Open assignment' }),
  );
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Assign driver' }),
  );
  for (const [name, option] of [
    [/^Driver/, 'Juan Cruz'],
    [/^Vehicle/, 'NEW 222 · Toyota Hilux'],
  ] as const) {
    const trigger = dialog.getByRole('button', { name });
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole('option', { name: option }));
    await filterPastSelectedOption(trigger, option);
  }
  await userEvent.click(dialog.getByRole('button', { name: 'Assign driver' }));
  expect(request).toHaveBeenCalledWith(
    '/assignments',
    expect.objectContaining({
      json: expect.objectContaining({
        driverId: 'driver-1',
        vehicleId: freeVehicle.id,
      }),
    }),
  );
});

it('shows the refresh message when the assignment changed (AC-26.4)', async () => {
  mockApi();
  request.mockRejectedValueOnce(
    new ApiError(409, {
      code: 'ASSIGNMENT_CHANGED',
      message: 'This assignment changed. Refresh and try again.',
    }),
  );
  showFromDriverPage();
  const dialog = await pickVehicleAndSave();
  expect(
    await within(dialog).findByText(
      'This assignment changed. Refresh and try again.',
    ),
  ).toBeVisible();
  const callsBefore = list.mock.calls.length;
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Refresh' }),
  );
  expect(
    within(dialog).queryByText(
      'This assignment changed. Refresh and try again.',
    ),
  ).not.toBeInTheDocument();
  expect(list.mock.calls.length).toBeGreaterThan(callsBefore);
});

it('asks to confirm an expired license, then resends with the code (AC-26.5)', async () => {
  mockApi(null);
  request
    .mockRejectedValueOnce(
      new ApiError(422, {
        code: 'CONFIRMATION_REQUIRED',
        message: 'Please confirm to continue.',
        details: [
          {
            field: 'driverId',
            code: 'LICENSE_EXPIRED',
            message: "This driver's license expired on 1 Jan 2020.",
          },
        ],
      }),
    )
    .mockResolvedValueOnce(current);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AssignDialog
        csrfToken="csrf"
        driver={{ id: 'driver-1', label: 'Juan D. Cruz' }}
        trigger={<Button>Assign vehicle</Button>}
      />
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Assign vehicle' }));
  const dialog = await screen.findByRole('dialog', { name: 'Assign driver' });
  await userEvent.click(
    within(dialog).getByRole('button', { name: /^Vehicle/ }),
  );
  await userEvent.click(
    await screen.findByRole('option', { name: 'NEW 222 · Toyota Hilux' }),
  );
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Assign driver' }),
  );
  const review = await screen.findByRole('alertdialog', {
    name: 'Review warnings',
  });
  expect(review).toHaveTextContent(
    "This driver's license expired on 1 Jan 2020.",
  );
  await userEvent.click(
    within(review).getByRole('button', { name: 'Confirm and save' }),
  );
  expect(request).toHaveBeenLastCalledWith(
    '/assignments',
    expect.objectContaining({
      json: expect.objectContaining({
        confirmWarnings: ['LICENSE_EXPIRED'],
      }) as unknown,
    }),
  );
});

it('releases with an optional note (AC-26.3)', async () => {
  mockApi();
  request.mockResolvedValueOnce({
    ...current,
    endedAt: '2026-11-30T01:00:00Z',
  });
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReleaseDialog
        assignment={current}
        csrfToken="csrf"
        open
        onOpenChange={onOpenChange}
      />
    </QueryClientProvider>,
  );
  const dialog = await screen.findByRole('alertdialog', {
    name: 'Release Juan D. Cruz from OLD 111?',
  });
  await userEvent.type(within(dialog).getByLabelText(/Note/), 'Back to pool');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Release driver' }),
  );
  expect(request).toHaveBeenCalledWith('/assignments/assignment-old/end', {
    method: 'POST',
    json: { note: 'Back to pool' },
    csrfToken: 'csrf',
  });
  expect(onOpenChange).toHaveBeenCalledWith(false);
});
