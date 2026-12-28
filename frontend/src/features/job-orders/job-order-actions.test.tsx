// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { canReload } from '@/test/can-reload';
import { setupRadixDom } from '@/test/radix';
import type { JobOrder } from './api';
import { JobOrderActions, JobOrderRowActions } from './job-order-actions';
import { JobOrderReceipts } from './job-order-receipts';
import { order } from './test-fixtures';

setupRadixDom();

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    promise: vi.fn((promise: Promise<unknown>) => ({ unwrap: () => promise })),
  },
}));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const request = vi.fn();
let client: QueryClient;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  request.mockReset();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  sessionStorage.clear();
});

function show(record: JobOrder, Actions = JobOrderActions): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <Actions order={record} csrfToken="csrf" />
    </QueryClientProvider>,
  );
}

it('previews a receipt in the job order and exposes a separate original download', async () => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', '/api/v1');
  request.mockResolvedValueOnce([
    {
      id: 'receipt',
      file: {
        id: 'receipt-image',
        originalName: 'receipt.png',
        mimeType: 'image/png',
        sizeBytes: 100,
        hasThumbnail: false,
      },
      uploadedBy: { id: 'uploader', name: 'Fleet Officer' },
      createdAt: '2026-11-20T01:00:00.000Z',
    },
  ]);
  show(order('COMPLETED', []), JobOrderReceipts);

  expect(await screen.findByRole('link', { name: 'Download' })).toHaveAttribute(
    'href',
    '/api/v1/files/receipt-image',
  );
  await userEvent.click(screen.getByRole('button', { name: 'View receipt' }));
  const preview = within(screen.getByRole('dialog', { name: 'receipt.png' }));
  expect(preview.getByRole('img', { name: 'receipt.png' })).toHaveAttribute(
    'src',
    '/api/v1/files/receipt-image/preview',
  );
});

it('shows only the actions the server allows', () => {
  show(order('FOR_APPROVAL', ['approve', 'return']));
  expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Return' })).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Submit for approval' }),
  ).toBeNull();
  expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
});

it('tells the user someone else acted first and reloads the job order (409)', async () => {
  request.mockRejectedValueOnce(
    new ApiError(409, {
      code: 'JOB_ORDER_STATE_CHANGED',
      message: 'This job order was already approved.',
    }),
  );
  show(order('FOR_APPROVAL', ['approve']));
  await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await vi.waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      'This job order was already approved.',
    ),
  );
  expect(request).toHaveBeenCalledWith('/job-orders/jo-1/approve', {
    method: 'POST',
    json: { expectedUpdatedAt: '2026-11-20T01:00:00.000Z' },
    csrfToken: 'csrf',
  });
  expect(client.invalidateQueries).toHaveBeenCalledWith({
    queryKey: ['job-orders'],
  });
});

it('sends the version first shown after a background refresh, then the latest once told (AC-20.6)', async () => {
  const opened = order('FOR_APPROVAL', ['approve']);
  const edited = { ...opened, updatedAt: '2026-11-20T02:00:00.000Z' };
  const page = (record: JobOrder) => (
    <QueryClientProvider client={client}>
      <JobOrderActions order={record} csrfToken="csrf" />
    </QueryClientProvider>
  );
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
  client = new QueryClient();
  request
    .mockRejectedValueOnce(
      new ApiError(409, {
        code: 'JOB_ORDER_STATE_CHANGED',
        message: 'This job order changed after you opened it.',
      }),
    )
    .mockResolvedValueOnce(edited);
  const { rerender } = render(page(opened));
  rerender(page(edited));

  await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await vi.waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      'This job order changed after you opened it.',
    ),
  );
  expect(request.mock.calls[0]?.[1]).toMatchObject({
    json: { expectedUpdatedAt: opened.updatedAt },
  });
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled(),
  );
  // Edited again while they review the version they were told about.
  rerender(page({ ...edited, updatedAt: '2026-11-20T03:00:00.000Z' }));

  await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(request.mock.calls[1]?.[1]).toMatchObject({
    json: { expectedUpdatedAt: edited.updatedAt },
  });
});

it('lists the parts to issue and every short part when stock is insufficient', async () => {
  request.mockRejectedValueOnce(
    new ApiError(422, {
      code: 'INSUFFICIENT_STOCK',
      message: 'Some parts are short.',
      details: [
        {
          field: 'materials.0',
          message: 'BRK-01: available 1.00, needed 2.00.',
        },
        {
          field: 'materials.1',
          message: 'OIL-01: available 0.00, needed 4.00.',
        },
      ],
    }),
  );
  show(order('IN_PROGRESS', ['complete']));
  await userEvent.click(screen.getByRole('button', { name: 'Complete' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Complete job order',
  });
  expect(dialog).toHaveTextContent('BRK-01 Brake pads · 2.00 Set');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Complete job order' }),
  );
  expect(
    await within(dialog).findByText('BRK-01: available 1.00, needed 2.00.'),
  ).toBeInTheDocument();
  expect(dialog).toHaveTextContent('OIL-01: available 0.00, needed 4.00.');
  expect(request.mock.calls[0]?.[1]).toMatchObject({
    json: { dateCompleted: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
  });
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

it('keeps the completion date after taking the link to restore the start date', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));
  const missing = {
    ...order('IN_PROGRESS', ['complete', 'update']),
    dateStarted: null,
  };
  request.mockRejectedValueOnce(
    new ApiError(422, {
      code: 'JOB_ORDER_START_DATE_REQUIRED',
      message: 'Restore the start date.',
    }),
  );
  show(missing);
  await userEvent.click(screen.getByRole('button', { name: 'Complete' }));
  await userEvent.click(screen.getByRole('button', { name: 'Date completed' }));
  await userEvent.click(
    screen.getByRole('button', { name: /December 19th, 2026/ }),
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'Complete job order' }),
  );
  const edit = await screen.findByRole('link', { name: 'Edit the start date' });
  expect(edit).toHaveAttribute('href', '/job-orders/jo-1/edit');
  edit.addEventListener('click', (event) => event.preventDefault(), {
    once: true,
  });
  await userEvent.click(edit);
  expect(screen.queryByRole('alertdialog')).toBeNull();

  cleanup();
  show({ ...missing, dateStarted: '2026-12-18' });
  await userEvent.click(screen.getByRole('button', { name: 'Complete' }));
  expect(
    screen.getByRole('button', { name: 'Date completed' }),
  ).toHaveTextContent('19 Dec 2026');
});

it('tells a user without edit permission how to recover from the row-menu Complete dialog', async () => {
  const missing = { ...order('IN_PROGRESS', ['complete']), dateStarted: null };
  request.mockResolvedValueOnce(missing).mockRejectedValueOnce(
    new ApiError(422, {
      code: 'JOB_ORDER_START_DATE_REQUIRED',
      message: 'Restore the start date.',
    }),
  );
  show(missing, JobOrderRowActions);
  await userEvent.click(screen.getByRole('button', { name: /^Actions for/ }));
  await userEvent.click(
    await screen.findByRole('menuitem', { name: 'Complete' }),
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'Complete job order' }),
  );
  expect(
    await screen.findByText(/ask a colleague with permission/iu),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'Edit the start date' }),
  ).toBeNull();
});

it.each([
  {
    action: 'start',
    status: 'APPROVED',
    open: 'Start',
    submit: 'Start work',
    name: 'Date started',
    field: 'dateStarted',
  },
  {
    action: 'complete',
    status: 'IN_PROGRESS',
    open: 'Complete',
    submit: 'Complete job order',
    name: 'Date completed',
    field: 'dateCompleted',
  },
] as const)(
  'focuses $field after a refusal from the details and row menu',
  async (scenario) => {
    vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));
    const record = {
      ...order(scenario.status, [scenario.action]),
      dateStarted: '2026-12-18',
    };
    const message = 'Choose the date confirmed by the office.';
    for (const Actions of [JobOrderActions, JobOrderRowActions]) {
      request.mockReset();
      if (Actions === JobOrderRowActions) request.mockResolvedValueOnce(record);
      request
        .mockRejectedValueOnce(
          new ApiError(400, {
            code: 'VALIDATION_FAILED',
            message: 'Invalid date.',
            details: [{ field: scenario.field, message }],
          }),
        )
        .mockResolvedValueOnce(record);
      show(record, Actions);
      if (Actions === JobOrderRowActions) {
        await userEvent.click(
          screen.getByRole('button', { name: /^Actions for/ }),
        );
        await userEvent.click(
          await screen.findByRole('menuitem', { name: scenario.open }),
        );
      } else {
        await userEvent.click(
          screen.getByRole('button', { name: scenario.open }),
        );
      }
      const dialog = await screen.findByRole('dialog', {
        name: scenario.submit,
      });
      const date = within(dialog).getByRole('button', { name: scenario.name });
      const submit = within(dialog).getByRole('button', {
        name: scenario.submit,
      });
      await userEvent.click(submit);
      expect(await within(dialog).findByText(message)).toBeVisible();
      expect(date).toHaveFocus();
      expect(date).toHaveTextContent('20 Dec 2026');
      await userEvent.click(date);
      await userEvent.click(
        screen.getByRole('button', { name: /December 19th, 2026/ }),
      );
      await userEvent.click(submit);
      expect(request).toHaveBeenLastCalledWith(
        `/job-orders/jo-1/${scenario.action}`,
        {
          method: 'POST',
          csrfToken: 'csrf',
          json: { [scenario.field]: '2026-12-19' },
        },
      );
      cleanup();
    }
  },
);

it('requires a reason before cancelling', async () => {
  show(order('DRAFT', ['cancel']));
  await userEvent.click(
    screen.getByRole('button', { name: 'Cancel job order' }),
  );
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Cancel job order' }),
  );
  expect(
    await within(dialog).findByText('Enter a reason.'),
  ).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('shows Change JO number only when allowed, including on a cancelled order', () => {
  show(order('CANCELLED', ['changeNumber']));
  expect(
    screen.getByRole('button', { name: 'Change JO number' }),
  ).toBeInTheDocument();
  cleanup();
  show(order('CANCELLED', []));
  expect(
    screen.queryByRole('button', { name: 'Change JO number' }),
  ).not.toBeInTheDocument();
});

async function openChangeNumber() {
  show(order('COMPLETED', ['changeNumber']));
  await userEvent.click(
    screen.getByRole('button', { name: 'Change JO number' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Change JO number',
  });
  return { dialog, input: within(dialog).getByLabelText('JO number') };
}

it('changes the JO number and refreshes the job order', async () => {
  request.mockResolvedValueOnce({
    ...order('COMPLETED', ['changeNumber']),
    number: 'JO-2026-0137',
  });
  const { dialog, input } = await openChangeNumber();
  expect(input).toHaveValue('0007');
  expect(within(dialog).getByText('JO-2026-')).toBeInTheDocument();
  await userEvent.clear(input);
  await userEvent.type(input, '0137');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Change JO number' }),
  );
  await vi.waitFor(() =>
    expect(request).toHaveBeenCalledWith('/job-orders/jo-1/number', {
      method: 'POST',
      json: { numberSeq: 137 },
      csrfToken: 'csrf',
    }),
  );
  expect(toast.success).toHaveBeenCalledWith('JO-2026-0137 saved.');
  expect(client.invalidateQueries).toHaveBeenCalled();
  await vi.waitFor(() => expect(dialog).not.toBeInTheDocument());
});

it('shows a duplicate JO number in the dialog and keeps it open', async () => {
  const message = 'This JO number is already in use.';
  request.mockRejectedValueOnce(
    new ApiError(409, {
      code: 'CONFLICT',
      message,
      details: [{ field: 'numberSeq', message }],
    }),
  );
  const { dialog, input } = await openChangeNumber();
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Change JO number' }),
  );
  await vi.waitFor(() => expect(input).toHaveAccessibleDescription(message));
  expect(dialog).toBeInTheDocument();
  expect(toast.error).not.toHaveBeenCalled();
});

it('asks for a JO number from 1 to 9999', async () => {
  const { dialog, input } = await openChangeNumber();
  const confirm = within(dialog).getByRole('button', {
    name: 'Change JO number',
  });
  await userEvent.clear(input);
  await userEvent.click(confirm);
  expect(input).toHaveAccessibleDescription('Enter a JO number.');
  await userEvent.type(input, '0000');
  await userEvent.click(confirm);
  expect(input).toHaveAccessibleDescription('Use 1 to 9999.');
  expect(request).not.toHaveBeenCalled();
});

it('asks to confirm a far-off JO number and resends with the warning', async () => {
  const message =
    'JO-2026-0999 is more than 100 after the last JO number used in 2026 (JO-2026-0012). Check it before saving.';
  request
    .mockRejectedValueOnce(
      new ApiError(422, {
        code: 'CONFIRMATION_REQUIRED',
        message: 'Please confirm to continue.',
        details: [{ code: 'JO_NUMBER_JUMP', field: 'numberSeq', message }],
      }),
    )
    .mockResolvedValueOnce({
      ...order('COMPLETED', ['changeNumber']),
      number: 'JO-2026-0999',
    });
  const { dialog, input } = await openChangeNumber();
  await userEvent.clear(input);
  await userEvent.type(input, '0999');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Change JO number' }),
  );
  const confirm = await screen.findByRole('alertdialog');
  expect(confirm).toHaveTextContent(message);
  await userEvent.click(
    within(confirm).getByRole('button', { name: 'Confirm and save' }),
  );
  await vi.waitFor(() =>
    expect(request).toHaveBeenLastCalledWith('/job-orders/jo-1/number', {
      method: 'POST',
      json: { numberSeq: 999, confirmWarnings: ['JO_NUMBER_JUMP'] },
      csrfToken: 'csrf',
    }),
  );
  expect(toast.success).toHaveBeenCalledWith('JO-2026-0999 saved.');
});

it('asks before a typed reason is discarded (TC-UI-12)', async () => {
  show(order('DRAFT', ['cancel']));
  await userEvent.click(
    screen.getByRole('button', { name: 'Cancel job order' }),
  );
  await userEvent.type(await screen.findByRole('textbox'), 'Duplicate');
  await userEvent.click(screen.getByRole('button', { name: 'Go back' }));
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.getByRole('textbox')).toHaveValue('Duplicate');
  await userEvent.keyboard('{Escape}');
  await userEvent.click(
    screen.getByRole('button', { name: 'Discard changes' }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('asks about a typed reason until it is saved, not while the page refreshes (TC-UI-12)', async () => {
  let save: (value: unknown) => void = () => undefined;
  request.mockReturnValueOnce(new Promise((resolve) => (save = resolve)));
  show(order('FOR_APPROVAL', ['return']));
  vi.mocked(client.invalidateQueries).mockReturnValue(
    new Promise(() => undefined),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Return' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.type(dialog.getByRole('textbox'), 'Add the parts');
  await userEvent.click(dialog.getByRole('button', { name: /^Return/ }));
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(canReload()).toBe(false);
  save({});
  await vi.waitFor(() => expect(canReload()).toBe(true));
});
