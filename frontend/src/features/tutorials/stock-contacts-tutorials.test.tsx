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
import { DirectoryFormDialog } from '@/features/maintenance-directory/directory-form-dialog';
import { Reports } from '@/features/reports/reports';
import type { SparePart } from '@/features/spare-parts/api';
import { RecordMovementButton } from '@/features/spare-parts/movement-dialog';
import { PartDialog } from '@/features/spare-parts/part-dialog';
import { downloadFromBrowserApi, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { setupTutorialLayout } from './test-utils';
import { markTutorialSeen } from './tutorial-memory';
import { TutorialProvider } from './tutorial-provider';
import { TakeATourButton } from './take-a-tour';

// TC-45.2 and TC-45.4 (T-7.12): spare part, stock movement, vendor, mechanic, and report export tutorials.

setupRadixDom();
setupTutorialLayout();

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
  downloadFromBrowserApi: vi.fn(),
}));

const part: SparePart = {
  id: 'part-1',
  code: 'SP-00001',
  name: 'Test oil',
  unit: 'LITER',
  source: 'PURCHASED',
  condition: 'NEW',
  minimumStock: '1.00',
  currentStock: '3.00',
  isLowStock: false,
  lastUnitPrice: null,
  defaultVendor: null,
  remarks: null,
  isActive: true,
};

let request = vi.fn();
let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `stock-user-${userCount}`;
  request = vi.fn().mockResolvedValue({});
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 1 },
    }),
    request,
    upload: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.mocked(downloadFromBrowserApi).mockReset();
});

function renderWithTutorials(ui: ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TutorialProvider userId={userId}>{ui}</TutorialProvider>
    </QueryClientProvider>,
  );
}

const tip = (name: string) => screen.findByRole('dialog', { name });
const waitForNoTip = (name: string) =>
  waitFor(() => expect(screen.queryByRole('dialog', { name })).toBeNull());

it('follows the selected movement type and keeps typed quantities', async () => {
  const user = userEvent.setup();
  renderWithTutorials(<RecordMovementButton part={part} csrfToken="csrf" />);
  await user.click(screen.getByRole('button', { name: 'Record movement' }));

  expect(await tip('Choose the movement type')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Enter what arrived')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Enter what arrived');
  const dialog = screen.getByRole('dialog', { name: 'Record movement' });
  const receive = within(
    within(dialog).getByRole('tabpanel', { name: 'Receive' }),
  );
  await user.type(receive.getByLabelText('Quantity', { exact: true }), '2');

  await user.click(within(dialog).getByRole('tab', { name: 'Issue' }));
  expect(await tip('Choose the movement type')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Enter what was issued')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Enter what was issued');

  await user.click(within(dialog).getByRole('tab', { name: 'Receive' }));
  expect(
    screen.queryByRole('dialog', { name: /Choose the movement/ }),
  ).toBeNull();
  expect(receive.getByLabelText('Quantity', { exact: true })).toHaveValue('2');
  await user.click(within(dialog).getByRole('button', { name: 'Take a tour' }));
  expect(await tip('Choose the movement type')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('shows the Active switch step only when editing a part', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <PartDialog csrfToken="csrf" close={vi.fn()} returnFocus={vi.fn()} />,
  );
  expect(await tip('Name the part')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Set the unit and minimum stock')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Add the spare part')).toBeInTheDocument();
  cleanup();

  renderWithTutorials(
    <PartDialog
      part={part}
      csrfToken="csrf"
      close={vi.fn()}
      returnFocus={vi.fn()}
    />,
  );
  expect(await tip('Correct the catalog details')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Switch it off to retire the part')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('keeps a typed vendor name through its tutorial and saves only from Add vendor', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <DirectoryFormDialog
      directory="vendors"
      record={null}
      csrfToken="csrf"
      onClose={vi.fn()}
      onSaved={vi.fn()}
      returnFocus={vi.fn()}
    />,
  );
  expect(await tip('Enter the vendor’s name')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Enter the vendor’s name');
  await user.type(screen.getByLabelText('Name'), 'Calapan Auto Supply');
  const form = screen.getByRole('dialog', { name: 'New vendor' });
  await user.click(within(form).getByRole('button', { name: 'Take a tour' }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  expect(await tip('Add the vendor')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Add the vendor');

  expect(screen.getByLabelText('Name')).toHaveValue('Calapan Auto Supply');
  expect(request).not.toHaveBeenCalled();
  await user.click(within(form).getByRole('button', { name: 'Add vendor' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
});

it('starts the mechanic edit tutorial with its Active switch step', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <DirectoryFormDialog
      directory="mechanics"
      record={{
        id: 'mechanic-1',
        firstName: 'Pedro',
        middleName: null,
        lastName: 'Santos',
        contactNumber: null,
        address: null,
        isActive: true,
      }}
      csrfToken="csrf"
      onClose={vi.fn()}
      onSaved={vi.fn()}
      returnFocus={vi.fn()}
    />,
  );
  expect(await tip('Correct the mechanic’s details')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Switch it off to retire the mechanic')).toBeInTheDocument();
});

it('explains the report prerequisites on replay when downloading is unavailable', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'page:reports');
  renderWithTutorials(
    <>
      <TakeATourButton />
      <Reports reportTypes={['fuel-entries']} />
    </>,
  );

  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  await user.click(screen.getByRole('menuitem', { name: 'Download report' }));
  const dialog = await tip('Download the report');
  expect(dialog).toHaveTextContent('Choose a report type');
  expect(within(dialog).queryByRole('button', { name: 'Continue' })).toBeNull();
  await user.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitForNoTip('Download the report');

  await user.click(screen.getByRole('button', { name: 'Report type' }));
  await user.click(screen.getByRole('option', { name: 'Fuel usage' }));
  await user.click(screen.getByRole('button', { name: 'Download .xlsx' }));
  expect(
    within(await tip('Download the report')).getByRole('button', {
      name: 'Continue',
    }),
  ).toBeInTheDocument();
  expect(downloadFromBrowserApi).not.toHaveBeenCalled();
});

it('downloads a report only on Continue after the first Download .xlsx', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'page:reports');
  // Not an .xlsx, so the page stops at an error instead of saving a file.
  vi.mocked(downloadFromBrowserApi).mockResolvedValue(new Blob());
  renderWithTutorials(<Reports reportTypes={['fuel-entries']} />);
  await user.click(screen.getByRole('button', { name: 'Report type' }));
  await user.click(screen.getByRole('option', { name: 'Fuel usage' }));

  await user.click(screen.getByRole('button', { name: 'Download .xlsx' }));
  expect(await tip('Download the report')).toBeInTheDocument();
  expect(downloadFromBrowserApi).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(downloadFromBrowserApi).toHaveBeenCalledTimes(1));
  expect(downloadFromBrowserApi).toHaveBeenCalledWith('/reports/fuel-entries');
});

it('skips the first report download on Cancel, then downloads directly', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'page:reports');
  // Not an .xlsx, so the page stops at an error instead of saving a file.
  vi.mocked(downloadFromBrowserApi).mockResolvedValue(new Blob());
  renderWithTutorials(<Reports reportTypes={['fuel-entries']} />);
  await user.click(screen.getByRole('button', { name: 'Report type' }));
  await user.click(screen.getByRole('option', { name: 'Fuel usage' }));
  const download = screen.getByRole('button', { name: 'Download .xlsx' });

  await user.click(download);
  expect(await tip('Download the report')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitForNoTip('Download the report');
  expect(downloadFromBrowserApi).not.toHaveBeenCalled();

  await user.click(download);
  await waitFor(() => expect(downloadFromBrowserApi).toHaveBeenCalledTimes(1));
  expect(
    screen.queryByRole('dialog', { name: 'Download the report' }),
  ).toBeNull();
});
