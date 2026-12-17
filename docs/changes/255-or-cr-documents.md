# #255 Separate OR and CR registration documents

- Data model: added `CompliancePeriod.crDocumentFileId` (optional FK to files, Restrict, indexed) and the `PeriodCrDocument` relation; `documentFileId` is the OR for registration and the policy for insurance
- API spec: `createVehiclePeriod`, `updatePeriod`, and `initialPeriods` accept `crDocumentFileId`; `CompliancePeriod` returns `crDocument` (nullable); new 400 cases for a missing CR, the same file as the OR and the CR, and a CR on insurance
- UI flows: §4.6 has OR, CR, and Document fields, and the Compliance timeline shows each document as a split button (OR, CR, or Policy; view plus download icon), or "CR not uploaded"
- Test plan: added AC-09.5 and AC-12.5 to the traceability table; added TC-09.5 and TC-12.5; updated TC-09.4, TC-11.1, and TC-12.2
