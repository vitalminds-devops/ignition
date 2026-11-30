# #32 Vehicle summary (km/L) and profile Overview and Fuel tabs

- API spec and openapi: `GET /vehicles/{vehicleId}/summary` is `read Vehicle (office roles)`, so Drivers get 403 as the test-plan access matrix says (decided with the dev); notes on the Manila default month, `from`/`to` validation, BR-15 nulls, and zero maintenance until M3
- UI flows: the Overview tab's chart shows liters per month, for roles that read fuel
- Test plan: none (TC-06.1, TC-06.2, TC-BR-15 already listed)
