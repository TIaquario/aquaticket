/*
  Warnings:

  - A unique constraint covering the columns `[name]` on the table `Ticket` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "Ticket_name_key" ON "Ticket"("name");
