-- Add per-ticket image fit mode for public cards
ALTER TABLE "Ticket"
ADD COLUMN IF NOT EXISTS "imageFit" TEXT DEFAULT 'CONTAIN';