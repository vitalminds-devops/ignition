# #39 Job order receipts, PDF, and maintenance totals

- API spec and OpenAPI describe the receipt category and available actions, the one-page PDF overflow behavior, and the range and statuses used for maintenance totals.
- The implementation adds the receipt table already described in the data model.
- Test plan covers inclusive requested dates, excluded cancelled orders, and complete totals when the printout omits details.
- Data model: the receipt relation names match the schema (`jobOrderReceipts`, `jobOrderReceipt`).
