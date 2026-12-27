# #364 Approve only the version the approver saw

- PRD: added AC-20.6
- API spec: `POST /job-orders/{jobOrderId}/approve` requires `expectedUpdatedAt`; job order list items include `updatedAt`; `JOB_ORDER_STATE_CHANGED` also covers an edit after the approver opened the job order
- Tech design: job order lifecycle and approval flow check the version in the same update
- UI flows: job order detail, Approve sends the version first shown
- Test plan: added TC-20.6
