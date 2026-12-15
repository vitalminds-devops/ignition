import { Prisma } from '#src/generated/prisma/client.js';

type Efficiency = {
  vehicleId: string;
  distance: Prisma.Decimal;
  liters: Prisma.Decimal;
};

/** BR-15: distance and liters measured after each vehicle's starting reading. */
export function fuelEfficiency(
  db: Prisma.TransactionClient,
  range: { from?: string; to?: string; vehicleId?: string },
) {
  return db.$queryRaw<Efficiency[]>`
    WITH readings AS (
      SELECT vehicle_id, liters, row_number() OVER trip_range AS reading_number,
        first_value(odometer) OVER trip_range AS first_odometer,
        last_value(odometer) OVER trip_range AS last_odometer
      FROM fuel_entries
      WHERE vehicle_id IS NOT NULL AND odometer IS NOT NULL
        ${range.from ? Prisma.sql`AND purchase_date >= ${range.from}::date` : Prisma.empty}
        ${range.to ? Prisma.sql`AND purchase_date <= ${range.to}::date` : Prisma.empty}
        ${range.vehicleId ? Prisma.sql`AND vehicle_id = ${range.vehicleId}::uuid` : Prisma.empty}
      WINDOW trip_range AS (
        PARTITION BY vehicle_id ORDER BY purchase_date, created_at, id
        ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
      )
    ), totals AS (
      SELECT vehicle_id, count(*) AS readings, min(first_odometer) AS first_odometer,
        max(last_odometer) AS last_odometer, sum(liters) AS liters,
        sum(liters) FILTER (WHERE reading_number > 1) AS later_liters
      FROM readings GROUP BY vehicle_id
    )
    SELECT totals.vehicle_id AS "vehicleId",
      last_odometer - coalesce(baseline.odometer, first_odometer) AS distance,
      CASE WHEN baseline.odometer IS NULL THEN later_liters ELSE totals.liters END AS liters
    FROM totals
    LEFT JOIN LATERAL (
      SELECT odometer FROM fuel_entries
      WHERE vehicle_id = totals.vehicle_id AND odometer IS NOT NULL
        AND purchase_date < ${range.from ?? null}::date
      ORDER BY purchase_date DESC, created_at DESC, id DESC LIMIT 1
    ) baseline ON true
    WHERE baseline.odometer IS NOT NULL OR totals.readings > 1
  `;
}
