# Report preview API

Office staff can inspect matching workbook rows before downloading Excel. The existing Reports module exposes a JSON preview with matching workbook filters, worksheet definitions, row order, authorization, and masking. Each worksheet has up to 20 rows and a flag indicating more matches.

A JSON route can reuse the worksheet loaders directly and avoid generating the full workbook on every preview. Adding a format switch to the download route would mix two response contracts. A separate workbook parser would generate and transfer more data than the preview needs.
