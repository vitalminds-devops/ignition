// NFR-01 / NFR-13 load test (T-6.2). Runs against the volume dataset from
// `pnpm run db:seed:volume` in backend/. See loadtest/README.md.
import { check, fail, sleep } from "k6";
import http from "k6/http";

const BASE_URL = (__ENV.BASE_URL || "http://localhost:3001/api/v1").replace(
  /\/$/,
  "",
);
const ORIGIN = __ENV.ORIGIN || "http://localhost:3000";
const PASSWORD = __ENV.LOAD_SEED_PASSWORD || fail("Set LOAD_SEED_PASSWORD");
const COOKIE_NAME = __ENV.SESSION_COOKIE_NAME || "ignition_session";
const DURATION = __ENV.DURATION || "10m";
const VUS = Number(__ENV.VUS || 50);

// Sessions shared by all virtual users: well under the login limits
// (20 per IP and 5 per username per 15 minutes), which stay as they are.
const POOL = [
  "load.admin.01",
  "load.admin.02",
  "load.fleet.03",
  "load.fleet.04",
  "load.fleet.05",
  "load.fleet.06",
  "load.maint.04",
  "load.maint.05",
  "load.maint.06",
  "load.viewer.03",
];

const REPORT_TYPES = [
  "vehicles",
  "compliance",
  "drivers",
  "assignments",
  "fuel-entries",
  "job-orders",
  "job-orders-with-materials",
  "spare-parts",
  "stock-ledger",
  "checklists",
  "car-washes",
  "vehicle-summary",
];

export const options = {
  scenarios: {
    mixed: {
      executor: "constant-vus",
      vus: VUS,
      duration: DURATION,
      exec: "mixed",
      tags: { kind: "api" },
    },
    // One-year exports run while the 50 users are busy, after they ramp in.
    reports: {
      executor: "per-vu-iterations",
      vus: 1,
      iterations: 1,
      startTime: "1m",
      maxDuration: DURATION,
      exec: "reports",
      tags: { kind: "report" },
    },
  },
  thresholds: {
    "http_req_duration{kind:api}": ["p(95)<500"],
    "http_req_duration{kind:report}": ["max<10000"],
    "http_req_failed{kind:api}": ["rate<0.01"],
    checks: ["rate>0.99"],
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

function login(username) {
  const res = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ username, password: PASSWORD }),
    {
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      tags: { name: "POST /auth/login" },
    },
  );
  if (res.status !== 200)
    fail(`Login failed for ${username}: ${res.status} ${res.body}`);
  const cookie = res.cookies[COOKIE_NAME];
  if (!cookie || !cookie.length)
    fail(`No ${COOKIE_NAME} cookie for ${username}`);
  return {
    username,
    cookie: `${COOKIE_NAME}=${cookie[0].value}`,
    csrf: res.json("data.csrfToken"),
  };
}

function headers(session, extra) {
  return Object.assign(
    { Cookie: session.cookie, Origin: ORIGIN, "X-CSRF-Token": session.csrf },
    extra,
  );
}

function get(session, path, name) {
  const res = http.get(`${BASE_URL}${path}`, {
    headers: headers(session),
    tags: { name: `GET ${name || path}` },
  });
  check(res, { [`GET ${name || path} 200`]: (r) => r.status === 200 });
  return res;
}

function loadTestIds(session, path) {
  const res = get(session, path);
  return res
    .json("data")
    .filter((item) => item.name.startsWith("Load test "))
    .map((item) => item.id);
}

export function setup() {
  const sessions = POOL.map(login);
  const admin = sessions[0];
  const vehicles = [];
  // The list shows one ownership at a time (company by default).
  for (const ownership of ["COMPANY", "PERSONAL"]) {
    for (let page = 1; page <= 3; page++) {
      const res = get(
        admin,
        `/vehicles?q=LOAD&ownership=${ownership}&pageSize=100&page=${page}`,
        "/vehicles?q",
      );
      const rows = res.json("data");
      vehicles.push(...rows.map((v) => ({ id: v.id, ownership })));
      if (rows.length < 100) break;
    }
  }
  if (vehicles.length < 300)
    fail(
      `Expected 300 load-test vehicles, found ${vehicles.length}. Run the volume seed.`,
    );
  const lookup = (type) =>
    loadTestIds(admin, `/lookups?type=${type}&pageSize=100`);
  return {
    sessions,
    vehicleIds: vehicles.map((v) => v.id),
    personalIds: vehicles
      .filter((v) => v.ownership === "PERSONAL")
      .map((v) => v.id),
    stations: lookup("FUEL_STATION"),
    departments: lookup("DEPARTMENT"),
    sites: lookup("SITE_AREA"),
    startedAt: Date.now(),
  };
}

const pick = (items) => items[Math.floor(Math.random() * items.length)];
const sessionFor = (data, role) =>
  pick(data.sessions.filter((s) => s.username.includes(`.${role}.`)));

function isoDate(daysAgo) {
  return new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
}

function vehicleProfile(data) {
  const s = sessionFor(data, "fleet");
  const id = pick(data.vehicleIds);
  get(s, `/vehicles/${id}`, "/vehicles/{id}");
  get(s, `/vehicles/${id}/summary`, "/vehicles/{id}/summary");
  get(
    s,
    `/vehicles/${id}/compliance-periods`,
    "/vehicles/{id}/compliance-periods",
  );
  get(s, `/fuel-entries?vehicleId=${id}`, "/fuel-entries?vehicleId");
  get(
    sessionFor(data, "maint"),
    `/job-orders?vehicleId=${id}`,
    "/job-orders?vehicleId",
  );
  get(
    sessionFor(data, "maint"),
    `/checklists?vehicleId=${id}`,
    "/checklists?vehicleId",
  );
  get(
    sessionFor(data, "maint"),
    `/car-washes?vehicleId=${id}`,
    "/car-washes?vehicleId",
  );
}

function createFuelEntry(data) {
  const s = sessionFor(data, "fleet");
  // Personal vehicles have no driver rules; one vehicle per VU keeps odometers rising.
  const vehicleId = data.personalIds[__VU % data.personalIds.length];
  const odometer = (
    2_000_000 + Math.floor((Date.now() - data.startedAt) / 100)
  ).toFixed(1);
  const body = {
    purchaseDate: isoDate(0),
    consumerType: "VEHICLE",
    vehicleId,
    odometer,
    poNumber: `LT-K6-${__VU}-${__ITER}`,
    poAmount: "2000.00",
    actualAmount: "1850.50",
    liters: "28.500",
    salesInvoice: `LT-K6-SI-${__VU}-${__ITER}`,
    fuelStationId: pick(data.stations),
    departmentId: pick(data.departments),
    siteAreaId: pick(data.sites),
    confirmWarnings: ["ODOMETER_JUMP", "ODOMETER_BELOW_LATEST"],
  };
  const res = http.post(`${BASE_URL}/fuel-entries`, JSON.stringify(body), {
    headers: headers(s, {
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    }),
    tags: { name: "POST /fuel-entries" },
  });
  check(res, { "POST /fuel-entries 201": (r) => r.status === 201 });
}

// [weight, action]: lists, profiles, the dashboard, and creates (test plan §6).
const ACTIONS = [
  [15, (d) => get(sessionFor(d, "fleet"), "/dashboard")],
  [5, (d) => get(sessionFor(d, "admin"), "/dashboard")],
  [
    12,
    (d) =>
      get(
        sessionFor(d, "fleet"),
        `/vehicles?page=${1 + Math.floor(Math.random() * 15)}`,
        "/vehicles?page",
      ),
  ],
  [
    3,
    (d) => get(sessionFor(d, "viewer"), "/vehicles?q=LOAD%2001", "/vehicles?q"),
  ],
  [20, vehicleProfile],
  [
    8,
    (d) =>
      get(
        sessionFor(d, "fleet"),
        `/fuel-entries?from=${isoDate(30)}&to=${isoDate(0)}`,
        "/fuel-entries?from",
      ),
  ],
  [7, (d) => get(sessionFor(d, "maint"), "/job-orders", "/job-orders")],
  [6, (d) => get(sessionFor(d, "maint"), "/checklists", "/checklists")],
  [4, (d) => get(sessionFor(d, "fleet"), "/compliance", "/compliance")],
  [3, (d) => get(sessionFor(d, "fleet"), "/drivers", "/drivers")],
  [3, (d) => get(sessionFor(d, "fleet"), "/assignments", "/assignments")],
  [3, (d) => get(sessionFor(d, "maint"), "/spare-parts", "/spare-parts")],
  [
    2,
    (d) => get(sessionFor(d, "maint"), "/stock-movements", "/stock-movements"),
  ],
  [2, (d) => get(sessionFor(d, "maint"), "/car-washes", "/car-washes")],
  [
    2,
    (d) =>
      get(sessionFor(d, "fleet"), "/reminders/summary", "/reminders/summary"),
  ],
  [2, (d) => get(sessionFor(d, "admin"), "/auth/me", "/auth/me")],
  [3, createFuelEntry],
];
const TOTAL_WEIGHT = ACTIONS.reduce((sum, [weight]) => sum + weight, 0);

export function mixed(data) {
  let roll = Math.random() * TOTAL_WEIGHT;
  for (const [weight, action] of ACTIONS) {
    roll -= weight;
    if (roll < 0) {
      action(data);
      break;
    }
  }
  // Think time between page loads.
  sleep(1 + Math.random() * 2);
}

export function reports(data) {
  const admin = sessionFor(data, "admin");
  const query = `from=${isoDate(365)}&to=${isoDate(0)}`;
  for (const type of REPORT_TYPES) {
    // The vehicle summary covers one vehicle and requires its id.
    const vehicle =
      type === "vehicle-summary" ? `&vehicleId=${data.vehicleIds[0]}` : "";
    const res = http.get(`${BASE_URL}/reports/${type}?${query}${vehicle}`, {
      headers: headers(admin),
      responseType: "none",
      timeout: "60s",
      tags: { name: `GET /reports/${type}` },
    });
    check(res, { [`report ${type} 200`]: (r) => r.status === 200 });
    console.log(
      `report ${type}: ${res.status} in ${Math.round(res.timings.duration)} ms`,
    );
  }
}
