-- Create table for payment orchestration lifecycle persistence
CREATE TABLE IF NOT EXISTS "payment_orchestrations" (
    "transaction_id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "lifecycle_state" TEXT NOT NULL,
    "provider_status" TEXT NOT NULL,
    "provider_transaction_id" TEXT,
    "idempotency_key" TEXT,
    "authorization_code" TEXT,
    "receipt" TEXT,
    "qr_code" TEXT,
    "qr_code_base64" TEXT,
    "expires_at" TIMESTAMP(3),
    "last_message" TEXT,
    "metadata" JSONB,
    "history" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "captured_at" TIMESTAMP(3),

    CONSTRAINT "payment_orchestrations_pkey" PRIMARY KEY ("transaction_id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_orchestrations_idempotency_key_key"
ON "payment_orchestrations"("idempotency_key");

CREATE INDEX IF NOT EXISTS "payment_orchestrations_order_id_idx"
ON "payment_orchestrations"("order_id");

CREATE INDEX IF NOT EXISTS "payment_orchestrations_created_at_idx"
ON "payment_orchestrations"("created_at");

CREATE INDEX IF NOT EXISTS "payment_orchestrations_lifecycle_state_idx"
ON "payment_orchestrations"("lifecycle_state");
