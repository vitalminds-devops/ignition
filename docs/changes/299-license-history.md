# #299 License history on the driver record

- UI flows: `/drivers/{id}` shows the License history with Add renewed license, Edit, and Void (replaces the license images block); added §4.7a Add renewed license and Edit license; §4.7 Edit driver drops the expiry and images (AC-47.5); tutorials add `action:driver-license.add`, `.edit`, `.void` and a License history step in `page:driver-detail`
- Test plan: TC-47.3 and TC-47.5 add FE unit; J9 adds a renewal step
