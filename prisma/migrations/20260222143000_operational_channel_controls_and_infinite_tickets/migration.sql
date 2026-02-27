ALTER TABLE "OperationalSettings"
  ADD COLUMN IF NOT EXISTS "pdvSalesEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "siteSalesEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "openWeekDaysPdv" INTEGER[] NOT NULL DEFAULT ARRAY[0,1,2,3,4,5,6],
  ADD COLUMN IF NOT EXISTS "openWeekDaysSite" INTEGER[] NOT NULL DEFAULT ARRAY[0,1,2,3,4,5,6],
  ADD COLUMN IF NOT EXISTS "pdvStartDate" DATE,
  ADD COLUMN IF NOT EXISTS "pdvEndDate" DATE,
  ADD COLUMN IF NOT EXISTS "siteStartDate" DATE,
  ADD COLUMN IF NOT EXISTS "siteEndDate" DATE;

UPDATE "OperationalSettings"
SET
  "openWeekDaysPdv" = CASE
    WHEN COALESCE(array_length("openWeekDaysPdv", 1), 0) = 0 THEN COALESCE("openWeekDays", ARRAY[0,1,2,3,4,5,6])
    ELSE "openWeekDaysPdv"
  END,
  "openWeekDaysSite" = CASE
    WHEN COALESCE(array_length("openWeekDaysSite", 1), 0) = 0 THEN COALESCE("openWeekDays", ARRAY[0,1,2,3,4,5,6])
    ELSE "openWeekDaysSite"
  END;
