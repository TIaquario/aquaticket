-- Performance optimizations for e-commerce and ticket lookup
-- Reconstructed from the manual SQL used in production/staging.

-- Add the active flag on Ticket when missing.
ALTER TABLE "Ticket"
ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

-- Ticket lookup / filtering
CREATE INDEX IF NOT EXISTS "Ticket_isActive_idx" ON "Ticket" ("isActive");
CREATE INDEX IF NOT EXISTS "Ticket_stock_idx" ON "Ticket" ("stock");

-- Order listing / recent activity
CREATE INDEX IF NOT EXISTS "Order_userId_createdAt_idx" ON "Order" ("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "Order_status_createdAt_idx" ON "Order" ("status", "createdAt");

-- Ticket instance lookup / QR / status scans
CREATE INDEX IF NOT EXISTS "TicketInstance_status_createdAt_idx" ON "TicketInstance" ("status", "createdAt");
CREATE INDEX IF NOT EXISTS "TicketInstance_qrCode_idx" ON "TicketInstance" ("qrCode");

-- Customer history / queries
CREATE INDEX IF NOT EXISTS "CustomerOrder_customerId_createdAt_idx" ON "CustomerOrder" ("customerId", "createdAt");
