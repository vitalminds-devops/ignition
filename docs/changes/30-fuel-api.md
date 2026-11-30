# #30 Fuel API with odometer rules and idempotency keys

- Data model: added `IdempotencyKey` (`idempotency_keys`); wrote out the `fuel_entries` CHECKs
- API spec and openapi: new 422 `ODOMETER_ABOVE_NEXT` for a back-dated reading above the next entry (decided with the dev); idempotency behavior (409 `IDEMPOTENCY_IN_PROGRESS`, 422 `IDEMPOTENCY_KEY_REUSED`, failed requests don't use up the key); `PATCH /fuel-entries/{id}` says how neighbors are ordered
- Tech design: idempotency keys and fuel odometer order in the data rules
- Test plan: none (TC-14.1 to TC-14.6, TC-15.1, TC-15.2, TC-16.1, TC-BR-16, TC-BR-17, TC-IDEM-01, TC-CONF-01 already listed)
