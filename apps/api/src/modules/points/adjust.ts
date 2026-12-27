import { z } from "zod";
import { prisma } from "../../db";
import { lockAccount, recordChange } from "./ledger";

async function adjust() {
  const [actorId, userId, requestId, delta, reason] = z.tuple([
    z.string().uuid(), z.string().uuid(), z.string().uuid(),
    z.coerce.number().int().min(-1000000).max(1000000).refine(n => n !== 0),
    z.string().trim().min(1).max(180),
  ]).parse(process.argv.slice(2));
  const row = await prisma.$transaction(async tx => {
    const admin = await tx.user.findFirst({ where: { id: actorId, role: "ADMIN" } });
    if (!admin) throw new Error("Requires administrator role");
    await lockAccount(tx, userId);
    return recordChange(tx, { actorId, userId, delta, reason, kind: "adjustment", requestId: "admin:" + requestId });
  });
  console.log(row.id);
}

adjust().catch(() => { console.error("调整失败，请核对角色、参数和余额。"); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
