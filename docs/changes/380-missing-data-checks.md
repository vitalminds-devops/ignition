# #380 Missing data checks

- PRD: AC-33.3 added; AC-15.1, AC-34.2, BR-17, and BR-40 clarified
- Tech design and API spec: a saved `Idempotency-Key` sent with different data is refused; `PART_UNIT_LOCKED` added
- Data model: `idempotency_keys.request_hash`
- UI flows: Has top load for Company vehicles only; locked part unit
- Test plan: TC-33.3 and TC-IDEM-02 added; TC-15.1, TC-34.2, and TC-BR-17 extended
