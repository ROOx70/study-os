import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { studyOsPrisma?: PrismaClient };

export const prisma =
  globalForPrisma.studyOsPrisma ??
  new PrismaClient({
    log: [],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.studyOsPrisma = prisma;
}
