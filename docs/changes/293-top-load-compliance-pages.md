# #293 Top load compliance pages and tutorials

- UI flows: `/compliance` gets a Top load column, a Type select that switches the status tabs to that type (with Not applicable for Top load), and "Add top load period"; the vehicle profile's Compliance tab and header and `/m/vehicle` show top load where it applies; `/expiring` adds a Top load tab; the dashboard renewals include top load; §4.3 adds the first top load tab; §4.6 covers top load periods; the `page:compliance` tutorial adds the Type select and `action:vehicle.create` names the Top load tab
- Test plan: TC-46.2 and TC-46.4 add FE unit (and E2E for TC-46.4); J5 adds a top load period
