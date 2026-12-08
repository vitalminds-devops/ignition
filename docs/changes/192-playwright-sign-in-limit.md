# #192 Keep the Playwright run within the sign-in limit

- Test plan §5: J1's serial Admin tests share the signed-in session instead of the changed password, so the suite stays within 20 sign-ins per IP (AC-01.5)
