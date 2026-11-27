// Supertest types response bodies as `any`; tests read the API envelope through these.
interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export const errorOf = (body: unknown): ErrorBody['error'] =>
  (body as ErrorBody).error;

export const dataOf = (body: unknown): unknown =>
  (body as { data: unknown }).data;
