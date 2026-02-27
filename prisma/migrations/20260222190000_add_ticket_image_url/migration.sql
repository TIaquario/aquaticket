-- Add per-ticket public image URL
ALTER TABLE "Ticket"
ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;