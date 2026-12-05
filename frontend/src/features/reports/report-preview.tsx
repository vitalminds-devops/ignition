import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatManilaDate } from '@/lib/formatters';

type Worksheet = {
  name: string;
  headers: string[];
  rows: (string | number | boolean | null)[][];
  hasMore: boolean;
};

export type ReportPreviewData = {
  filters: {
    from: string | null;
    to: string | null;
    plateNumber: string | null;
  };
  sheets: Worksheet[];
};

export function ReportPreview({ data }: { data: ReportPreviewData }) {
  const { from, to, plateNumber } = data.filters;
  const dates =
    from && to
      ? `${formatManilaDate(from)} to ${formatManilaDate(to)}`
      : from
        ? `From ${formatManilaDate(from)}`
        : to
          ? `Through ${formatManilaDate(to)}`
          : 'All dates';

  return (
    <>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span>{dates}</span>
        <span>{plateNumber ?? 'All vehicles'}</span>
      </p>
      {data.sheets.length === 1 ? (
        <WorksheetTable sheet={data.sheets[0]} />
      ) : (
        <Tabs defaultValue={data.sheets[0]?.name} className="min-w-0">
          <TabsList aria-label="Worksheets">
            {data.sheets.map(({ name }) => (
              <TabsTrigger key={name} value={name}>
                {name}
              </TabsTrigger>
            ))}
          </TabsList>
          {data.sheets.map((sheet) => (
            <TabsContent
              key={sheet.name}
              value={sheet.name}
              className="rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
            >
              <WorksheetTable sheet={sheet} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </>
  );
}

function WorksheetTable({ sheet }: { sheet: Worksheet }) {
  const count = sheet.rows.length;
  return (
    <div className="space-y-2">
      <p role="status" className="text-sm text-muted-foreground">
        {count === 0
          ? 'No records match these filters.'
          : sheet.hasMore
            ? `Showing the first ${count} rows. Download Excel for all results.`
            : `${count} ${count === 1 ? 'row' : 'rows'}`}
      </p>
      <Table
        aria-label={sheet.name}
        className="w-max min-w-full"
        containerProps={{
          role: 'region',
          'aria-label': `${sheet.name} table`,
          tabIndex: 0,
          className:
            'rounded-lg border [scrollbar-width:auto] focus-visible:ring-2 focus-visible:ring-ring',
        }}
      >
        <TableHeader className="bg-fill">
          <TableRow>
            {sheet.headers.map((header, index) => (
              <TableHead key={index} scope="col" className="px-3">
                {header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sheet.rows.map((row, index) => (
            <TableRow key={index}>
              {sheet.headers.map((_, column) => {
                const value = row[column];
                return (
                  <TableCell
                    key={column}
                    className="max-w-xs px-3 align-top whitespace-pre-wrap wrap-break-word tabular-nums"
                  >
                    {typeof value === 'boolean'
                      ? value
                        ? 'Yes'
                        : 'No'
                      : value}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
