import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import pdfMake from 'pdfmake';
import type { Content, TableCell } from 'pdfmake';
import type { detailView } from './job-order-view.js';

const require = createRequire(import.meta.url);
const fonts = join(
  dirname(require.resolve('pdfmake/package.json')),
  'fonts',
  'Roboto',
);
// The document only embeds the bundled fonts; never fetch URLs or read other files.
pdfMake.setUrlAccessPolicy(() => false);
pdfMake.setLocalAccessPolicy((path) => path.startsWith(fonts));
pdfMake.addFonts({
  Roboto: {
    normal: join(fonts, 'Roboto-Regular.ttf'),
    bold: join(fonts, 'Roboto-Medium.ttf'),
  },
});

type Order = ReturnType<typeof detailView>;
const maxMaterialRows = 21;

export function renderJobOrderPdf(order: Order): Promise<Buffer> {
  let omitted = order.materials.length > maxMaterialRows;
  function fit(value: string, limit: number) {
    const chars = Array.from(value.replace(/\s+/gu, ' ').trim());
    if (chars.length <= limit) return chars.join('');
    omitted = true;
    return chars.slice(0, limit - 1).join('') + '…';
  }
  function line(label: string, value: string, limit = 46): Content {
    return {
      text: [{ text: label + '  ', style: 'label' }, fit(value, limit)],
      noWrap: true,
    };
  }
  function cell(text: string): TableCell {
    return { text, noWrap: true };
  }

  const details: Content[] = [
    { text: order.number, style: 'heading' },
    {
      text:
        'Job order · ' +
        (order.serviceType === 'REPAIR' ? 'Repair' : 'Maintenance'),
      style: 'subtitle',
    },
    line(
      'Vehicle',
      [
        order.vehicle.plateNumber,
        order.vehicle.brand,
        order.vehicle.model,
      ].join(' · '),
    ),
    line('Driver', order.driver?.name ?? '—'),
    line('Mechanic', order.mechanic?.name ?? '—'),
    line(
      'Requested / Started / Completed',
      [
        order.dateRequested,
        order.dateStarted ?? '—',
        order.dateCompleted ?? '—',
      ].join(' / '),
    ),
    line('Odometer', order.odometer ? order.odometer + ' km' : '—'),
    line('Complaint', order.complaint, 51),
    line('Diagnosis', order.diagnosis ?? '—', 51),
    line('Work', order.workDescription ?? '—', 51),
    line('Remarks', order.remarks ?? '—', 51),
  ];
  const header = ['Material', 'Qty', 'Unit', 'Unit price', 'Amount'].map(
    (text) => ({ text, bold: true, fillColor: '#eff2f5' }),
  );
  const materials = order.materials
    .slice(0, maxMaterialRows)
    .map((item) => [
      cell(
        fit(item.description + (item.remarks ? ' · ' + item.remarks : ''), 23),
      ),
      cell(item.quantity),
      cell(fit(item.unit, 6)),
      cell(item.unitPrice.amount),
      cell(item.lineTotal.amount),
    ]);
  const approval = order.approvedBy
    ? 'Approved · ' + order.approvedBy.name
    : order.status === 'FOR_APPROVAL'
      ? 'For approval'
      : 'Not approved';
  const signatures = [
    ['Requested by', order.submittedBy?.name ?? order.createdBy.name],
    ['Approved by', order.approvedBy?.name ?? ''],
    ['Completed by', order.completedBy?.name ?? ''],
  ].map(([label, name]) => ({
    stack: [
      {
        text: '________________________',
        margin: [0, 0, 0, 2] as [number, number, number, number],
      },
      { text: label, bold: true },
      { text: fit(name, 14), noWrap: true },
    ],
  }));
  const summary: Content[] = [
    line('Materials cost', 'PHP ' + order.materialsCost.amount),
    line('Other cost', 'PHP ' + order.otherCost.amount),
    line('Total cost', 'PHP ' + order.totalCost.amount),
    line('Status', order.status.replaceAll('_', ' ')),
    line('Approval', approval),
    ...(order.approvedAt
      ? [line('Approved on', order.approvedAt.slice(0, 10))]
      : []),
  ];
  return pdfMake
    .createPdf({
      pageSize: 'A4',
      pageMargins: [36, 36, 36, 36],
      info: { title: order.number },
      defaultStyle: {
        font: 'Roboto',
        fontSize: 9,
        lineHeight: 1.15,
        color: '#202a35',
      },
      styles: {
        label: { bold: true },
        heading: { fontSize: 22, bold: true },
        subtitle: { bold: true, margin: [0, 2, 0, 12] },
        section: { fontSize: 11, bold: true, margin: [0, 12, 0, 4] },
      },
      content: [
        ...details,
        { text: 'Materials', style: 'section' },
        materials.length
          ? {
              layout: 'lightHorizontalLines',
              table: {
                headerRows: 1,
                widths: ['*', 65, 45, 98, 98],
                body: [header, ...materials],
              },
            }
          : { text: 'No materials recorded.' },
        { text: 'Totals and approval', style: 'section' },
        ...summary,
        ...(omitted
          ? [
              {
                text: 'Some details are omitted to fit one page. Totals include the full order.',
                margin: [0, 8, 0, 0] as [number, number, number, number],
              },
            ]
          : []),
        { columns: signatures, columnGap: 12, margin: [0, 22, 0, 0] },
      ],
    })
    .getBuffer();
}
