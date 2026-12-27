-- Tells a repeated request from a new one sent with the same key (#380).
ALTER TABLE "idempotency_keys" ADD COLUMN "request_hash" CHAR(64);
