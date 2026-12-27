// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { jobOrderKeys } from '@/features/job-orders/api';
import {
  JobOrderActions,
  JobOrderRowActions,
} from '@/features/job-orders/job-order-actions';
import { JobOrderReceipts } from '@/features/job-orders/job-order-receipts';
import { JobOrdersList } from '@/features/job-orders/job-orders-list';
import { order } from '@/features/job-orders/test-fixtures';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { TakeATourButton } from './take-a-tour';
import { setupTutorialLayout } from './test-utils';
import { markTutorialSeen } from './tutorial-memory';
import { isAnchorAvailable } from './tutorial-model';
import { TutorialProvider } from './tutorial-provider';

// TC-45.2 and TC-45.4 (T-7.10): job order action tutorials.

setupRadixDom();
setupTutorialLayout();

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
vi.mock('next/navigation', () => ({
  usePathname: () => '/job-orders',
  useRouter: () => ({ replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock('@/lib/env', () => ({
  getPublicEnv: () => ({ NEXT_PUBLIC_API_URL: '/api/v1' }),
}));

const receipt = {
  id: 'receipt-1',
  file: {
    id: 'file-1',
    originalName: 'brake-pads.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 100,
    hasThumbnail: false,
  },
  uploadedBy: { id: 'user-1', name: 'Ana Reyes' },
  createdAt: '2026-11-21T01:00:00.000Z',
};
let request = vi.fn();
const replace = vi.fn();
let search = '';
let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `job-order-user-${userCount}`;
  replace.mockClear();
  search = '';
  request = vi.fn((url: string) =>
    Promise.resolve(url.endsWith('/receipts') ? [receipt] : {}),
  );
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderWithTutorials(ui: ReactNode, client = new QueryClient()) {
  return render(
    <QueryClientProvider client={client}>
      <TutorialProvider userId={userId}>
        <TakeATourButton />
        {ui}
      </TutorialProvider>
    </QueryClientProvider>,
  );
}

const tip = (name: string) => screen.findByRole('dialog', { name });
const waitForNoTip = (name: string) =>
  waitFor(() => expect(screen.queryByRole('dialog', { name })).toBeNull());

it('keeps the hold reason through its tutorial and holds only from Put on hold', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <JobOrderActions order={order('IN_PROGRESS', ['hold'])} csrfToken="csrf" />,
  );
  await user.click(screen.getByRole('button', { name: 'Hold' }));

  expect(await tip('Say why work is paused')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Say why work is paused');
  await user.type(screen.getByLabelText('Reason'), 'Waiting for parts');
  const form = screen.getByRole('dialog', { name: 'Put on hold' });
  await user.click(within(form).getByRole('button', { name: 'Take a tour' }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  await user.click(await screen.findByRole('button', { name: 'Back' }));
  expect(await tip('Say why work is paused')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Put it on hold')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Put it on hold');

  expect(screen.getByLabelText('Reason')).toHaveValue('Waiting for parts');
  expect(request).not.toHaveBeenCalled();
  await user.click(within(form).getByRole('button', { name: 'Put on hold' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe('/job-orders/jo-1/hold');
});

it('runs the Change JO number tutorial the first time its dialog opens', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <JobOrderActions
      order={order('CANCELLED', ['changeNumber'])}
      csrfToken="csrf"
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Change JO number' }));
  expect(await tip('Enter the JO number')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Change the number')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('shows the parts step only when completing', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <JobOrderActions
      order={order('IN_PROGRESS', ['complete'])}
      csrfToken="csrf"
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Complete' }));
  expect(await tip('Check the completion date')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));

  expect(await tip('Check the parts')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('submits only on Continue after the first Submit tip, once', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <JobOrderActions order={order('DRAFT', ['submit'])} csrfToken="csrf" />,
  );
  const submit = screen.getByRole('button', { name: 'Submit for approval' });
  await user.click(submit);

  expect(await tip('Submit it for approval')).toBeInTheDocument();
  // The tip is modal: the highlighted button can't run the action again behind it.
  const blocked = await user.click(submit).catch((error: unknown) => error);
  expect(String(blocked)).toMatch(/pointer-events: none/);
  expect(request).not.toHaveBeenCalled();
  await user.dblClick(screen.getByRole('button', { name: 'Continue' }));

  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe('/job-orders/jo-1/submit');
});

it('cancels a first Approve without approving, then approves directly', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <JobOrderActions
      order={order('FOR_APPROVAL', ['approve', 'return'])}
      csrfToken="csrf"
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Approve' }));
  expect(await tip('Approve the job order')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitForNoTip('Approve the job order');
  expect(request).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Approve' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe('/job-orders/jo-1/approve');
});

it('opens the PDF in a new tab only on Continue after the first Print tip', async () => {
  const open = vi.fn();
  vi.stubGlobal('open', open);
  const user = userEvent.setup();
  renderWithTutorials(
    <JobOrderActions order={order('APPROVED', [])} csrfToken="csrf" />,
  );
  await user.click(screen.getByRole('link', { name: 'Print' }));

  expect(await tip('Print the job order')).toBeInTheDocument();
  expect(open).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Continue' }));

  await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
  expect(open).toHaveBeenCalledWith(
    '/api/v1/job-orders/jo-1/pdf',
    '_blank',
    'noopener,noreferrer',
  );
});

it('keeps a seen Print a plain new-tab link on the page and in a row menu', async () => {
  const open = vi.fn();
  vi.stubGlobal('open', open);
  markTutorialSeen(userId, 'action:job-order.print');
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  const record = order('APPROVED', []);
  client.setQueryData(jobOrderKeys.detail(record.id), record);
  const user = userEvent.setup();
  renderWithTutorials(
    <>
      <JobOrderActions order={record} csrfToken="csrf" />
      <JobOrderRowActions order={record} csrfToken="csrf" />
    </>,
    client,
  );
  // jsdom doesn't navigate; the link and its default action are what matter.
  const print = screen.getByRole('link', { name: 'Print' });
  const clicked = vi.fn((event: MouseEvent) => event.defaultPrevented);
  document.addEventListener('click', clicked);
  await user.click(print);
  expect(clicked).toHaveLastReturnedWith(false);

  await user.click(
    screen.getByRole('button', { name: 'Actions for JO-2026-0007' }),
  );
  const item = await screen.findByRole('menuitem', { name: 'Print' });
  expect(item).toHaveAttribute('href', '/api/v1/job-orders/jo-1/pdf');
  expect(item).toHaveAttribute('target', '_blank');
  document.removeEventListener('click', clicked);
  expect(open).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('dialog', { name: 'Print the job order' }),
  ).toBeNull();
});

it('renders the Job orders list with rows without looping', async () => {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn().mockResolvedValue({
      data: [order('DRAFT', [])],
      meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
    }),
    request,
    upload: vi.fn(),
  });
  markTutorialSeen(userId, 'page:job-orders');
  renderWithTutorials(<JobOrdersList canCreate canApprove csrfToken="csrf" />);

  expect(
    await screen.findByRole('button', { name: 'Actions for JO-2026-0007' }),
  ).toBeInTheDocument();
});

it('shows status filters only in All job orders and drops the selected status on entering the approval queue', async () => {
  const user = userEvent.setup();
  const list = vi.fn().mockResolvedValue({
    data: [],
    meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
  });
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  markTutorialSeen(userId, 'page:job-orders');
  search = 'status=DRAFT';
  const page = <JobOrdersList canCreate canApprove csrfToken="csrf" />;
  const { unmount } = renderWithTutorials(page);

  expect(
    screen.getByRole('button', { name: 'Draft', pressed: true }),
  ).toBeVisible();
  await user.click(screen.getByRole('tab', { name: 'Awaiting my approval' }));
  expect(replace).toHaveBeenCalledWith('/job-orders?awaitingMyApproval=true', {
    scroll: false,
  });
  unmount();

  search = 'awaitingMyApproval=true&status=DRAFT';
  renderWithTutorials(page);

  expect(screen.queryByRole('group', { name: 'Status' })).toBeNull();
  expect(
    screen.getByRole('group', { name: 'Job order filters' }),
  ).toBeVisible();
  expect(
    await screen.findByText('Nothing is waiting for your approval.'),
  ).toBeVisible();
  expect(list).toHaveBeenCalledWith(
    '/job-orders?awaitingMyApproval=true',
    expect.anything(),
  );
});

it('points a row menu Approve tip at that row’s ⋯ and approves that row on Continue', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  const record = order('FOR_APPROVAL', ['approve']);
  client.setQueryData(jobOrderKeys.detail(record.id), record);
  const user = userEvent.setup();
  renderWithTutorials(
    <JobOrderRowActions order={record} csrfToken="csrf" />,
    client,
  );
  const menu = screen.getByRole('button', { name: 'Actions for JO-2026-0007' });
  await user.click(menu);
  await user.click(await screen.findByRole('menuitem', { name: 'Approve' }));

  expect(await tip('Approve the job order')).toBeInTheDocument();
  expect(isAnchorAvailable('job-order-row-actions')).toBe(menu);
  expect(request).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Continue' }));

  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe('/job-orders/jo-1/approve');
});

it('shows permitted approval buttons in the list and keeps the other actions in the menu', async () => {
  const user = userEvent.setup();
  const record = order('FOR_APPROVAL', [
    'approve',
    'return',
    'update',
    'cancel',
  ]);
  const pendingOrder = { ...record, approvalActions: ['approve', 'return'] };
  const ownOrder = {
    ...record,
    id: 'jo-2',
    number: 'JO-2026-0008',
    approvalActions: ['return'],
  };
  const list = vi.fn().mockImplementation((url: string) =>
    Promise.resolve({
      data: url.startsWith('/job-orders') ? [pendingOrder, ownOrder] : [],
      meta: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
    }),
  );
  request.mockResolvedValue(record);
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  markTutorialSeen(userId, 'page:job-orders');
  renderWithTutorials(<JobOrdersList canCreate canApprove csrfToken="csrf" />);

  const row = within(await screen.findByRole('row', { name: /JO-2026-0007/ }));
  const ownRow = within(screen.getByRole('row', { name: /JO-2026-0008/ }));
  const approve = row.getByRole('button', { name: 'Approve' });
  expect(row.getByRole('button', { name: 'Return' })).toBeVisible();
  expect(ownRow.queryByRole('button', { name: 'Approve' })).toBeNull();
  expect(request).not.toHaveBeenCalled();

  await user.click(
    row.getByRole('button', { name: 'Actions for JO-2026-0007' }),
  );
  const menu = within(await screen.findByRole('menu'));
  for (const name of ['Edit', 'Print', 'Cancel job order', 'View details'])
    expect(await menu.findByRole('menuitem', { name })).toBeVisible();
  expect(menu.queryByRole('menuitem', { name: 'Approve' })).toBeNull();
  expect(menu.queryByRole('menuitem', { name: 'Return' })).toBeNull();
  await user.keyboard('{Escape}');
  request.mockClear();

  await user.click(approve);
  expect(await tip('Approve the job order')).toBeInTheDocument();
  expect(isAnchorAvailable('job-order-row-approve')).toBe(approve);
  expect(request).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith('/job-orders/jo-1/approve', {
      method: 'POST',
      json: { expectedUpdatedAt: '2026-11-20T01:00:00.000Z' },
      csrfToken: 'csrf',
    }),
  );
});

it('returns a job order directly from its row with a note', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'action:job-order.return');
  renderWithTutorials(
    <JobOrderRowActions
      order={{
        ...order('FOR_APPROVAL', []),
        approvalActions: ['return'],
      }}
      csrfToken="csrf"
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Return' }));
  const dialog = screen.getByRole('dialog', { name: 'Return for changes' });
  await user.click(
    within(dialog).getByRole('button', { name: 'Return job order' }),
  );
  expect(screen.getByText('Enter a note.')).toBeVisible();
  expect(request).not.toHaveBeenCalled();

  await user.type(
    within(dialog).getByLabelText('Note'),
    'Add a cost breakdown',
  );
  await user.click(
    within(dialog).getByRole('button', { name: 'Return job order' }),
  );
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith('/job-orders/jo-1/return', {
      method: 'POST',
      json: { note: 'Add a cost breakdown' },
      csrfToken: 'csrf',
    }),
  );
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Return' })).toHaveFocus(),
  );
});

it('replays a row’s Print from Take a tour without printing', async () => {
  const open = vi.fn();
  vi.stubGlobal('open', open);
  markTutorialSeen(userId, 'action:job-order.print');
  const user = userEvent.setup();
  // Until its actions load, a row registers Print alone.
  renderWithTutorials(
    <JobOrderRowActions order={order('DRAFT', ['submit'])} csrfToken="csrf" />,
  );
  await user.click(screen.getByRole('button', { name: 'Take a tour' }));

  expect(await tip('Print the job order')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Print the job order');
  expect(open).not.toHaveBeenCalled();
});

it('opens the file chooser only on Continue after the first Attach receipts tip', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <JobOrderReceipts
      order={order('IN_PROGRESS', ['attachReceipt'])}
      csrfToken="csrf"
    />,
  );
  const input = await screen.findByLabelText('Receipt files');
  const openChooser = vi.spyOn(input, 'click');
  await user.click(input);

  expect(await tip('Attach the receipts')).toBeInTheDocument();
  expect(openChooser).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Continue' }));

  await waitFor(() => expect(openChooser).toHaveBeenCalledTimes(1));
});

it('removes a receipt only from Remove receipt after its tutorial', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <JobOrderReceipts
      order={order('IN_PROGRESS', ['removeReceipt'])}
      csrfToken="csrf"
    />,
  );
  await user.click(
    await screen.findByRole('button', { name: 'Remove brake-pads.pdf' }),
  );

  expect(await tip('Check the receipt')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(await screen.findByRole('button', { name: 'Done' }));
  await waitForNoTip('Remove the receipt');
  expect(request).toHaveBeenCalledTimes(1); // the receipts list only
  await user.click(screen.getByRole('button', { name: 'Remove receipt' }));

  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      '/job-orders/jo-1/receipts/receipt-1',
      expect.objectContaining({ method: 'DELETE' }),
    ),
  );
});

it('shares the document view tutorial with receipts', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <JobOrderReceipts order={order('IN_PROGRESS', [])} csrfToken="csrf" />,
  );
  await user.click(await screen.findByRole('button', { name: 'View receipt' }));

  expect(await tip('Check the document')).toBeInTheDocument();
});
