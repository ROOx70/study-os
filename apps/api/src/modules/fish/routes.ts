import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { parseOrThrow } from "../../lib/validation";
import { requireAuth } from "../../middleware/auth";
import { lockAccount, recordChange } from "../points/ledger";

export const fishRouter = Router();
fishRouter.use(requireAuth);
const itemId = z.string().min(1).max(40);
const operation = z.object({ itemId, requestId: z.string().uuid() }).strict();
const preferences = z.object({
  name: z.string().trim().min(1).max(24),
  sound: z.boolean(),
  animation: z.boolean(),
  environment: z.enum(["pond", "sea", "night"]),
}).partial().strict();

async function state(userId: string) {
  const [fish, wallet, items, inventory, equipment] = await Promise.all([
    prisma.userFish.findUnique({ where: { userId } }),
    prisma.userPoints.findUnique({ where: { userId }, select: { balance: true } }),
    prisma.fishItem.findMany({ orderBy: [{ slot: "asc" }, { price: "asc" }] }),
    prisma.fishInventory.findMany({ where: { userId, quantity: { gt: 0 } }, select: { itemId: true, quantity: true } }),
    prisma.fishEquipment.findMany({ where: { userId }, select: { itemId: true, slot: true } }),
  ]);
  return {
    fish: fish ?? { name: "小澄", animation: true, sound: false, environment: "pond", feeds: 0 },
    balance: wallet?.balance ?? 0, items,
    inventory: Object.fromEntries(inventory.map(row => [row.itemId, row.quantity])),
    equipment: Object.fromEntries(equipment.map(row => [row.slot, row.itemId])),
  };
}

fishRouter.get("/", async (req, res) => { res.json(await state(req.auth!.userId)); });

fishRouter.patch("/", async (req, res) => {
  const userId = req.auth!.userId;
  const data = parseOrThrow(preferences, req.body);
  await prisma.userFish.upsert({ where: { userId }, create: { ...data, userId }, update: data });
  res.json(await state(userId));
});

fishRouter.post("/purchase", async (req, res) => {
  const userId = req.auth!.userId;
  const input = parseOrThrow(operation, req.body);
  await prisma.$transaction(async tx => {
    await lockAccount(tx, userId);
    const item = await tx.fishItem.findUnique({ where: { id: input.itemId } });
    if (!item) throw new AppError(404, "ITEM_NOT_FOUND", "商品不存在。");
    const requestId = "fish:" + input.requestId;
    const previous = await tx.pointsTransaction.findUnique({ where: { userId_requestId: { userId, requestId } } });
    const reason = "小鱼商城 · " + item.name;
    if (previous) {
      if (previous.reason !== reason) throw new AppError(409, "REQUEST_REUSED", "请重新选择商品。");
      return;
    }
    const key = { userId, itemId: item.id };
    const owned = await tx.fishInventory.findUnique({ where: { userId_itemId: key } });
    if (item.slot !== "food" && owned) return;
    await recordChange(tx, { userId, requestId, reason, kind: "purchase", delta: -item.price });
    await tx.fishInventory.upsert({
      where: { userId_itemId: key }, create: { ...key, quantity: 1 }, update: { quantity: { increment: 1 } },
    });
  });
  res.json(await state(userId));
});

fishRouter.post("/feed", async (req, res) => {
  const userId = req.auth!.userId;
  const { itemId, requestId } = parseOrThrow(operation, req.body);
  await prisma.$transaction(async tx => {
    await lockAccount(tx, userId);
    const prior = await tx.fishInteraction.findUnique({ where: { userId_requestId: { userId, requestId } } });
    if (prior) {
      if (prior.itemId !== itemId) throw new AppError(409, "REQUEST_REUSED", "请重新选择食物。");
      return;
    }
    const result = await tx.fishInventory.updateMany({
      where: { userId, itemId, item: { slot: "food" }, quantity: { gt: 0 } },
      data: { quantity: { decrement: 1 } },
    });
    if (!result.count) throw new AppError(409, "NO_FOOD", "背包里没有这种鱼食。");
    await tx.fishInteraction.create({ data: { userId, itemId, requestId } });
    await tx.userFish.upsert({ where: { userId }, create: { userId, feeds: 1 }, update: { feeds: { increment: 1 } } });
  });
  res.json(await state(userId));
});

fishRouter.post("/equip", async (req, res) => {
  const userId = req.auth!.userId;
  const input = parseOrThrow(z.object({ itemId, equipped: z.boolean() }).strict(), req.body);
  await prisma.$transaction(async tx => {
    await lockAccount(tx, userId);
    const owned = await tx.fishInventory.findFirst({
      where: { userId, itemId: input.itemId, quantity: { gt: 0 }, item: { slot: { not: "food" } } },
      include: { item: true },
    });
    if (!owned) throw new AppError(403, "NOT_OWNED", "请先购买这件装饰。");
    const slot = owned.item.slot;
    if (!input.equipped) {
      await tx.fishEquipment.deleteMany({ where: { userId, slot, itemId: input.itemId } });
      return;
    }
    await tx.fishEquipment.upsert({
      where: { userId_slot: { userId, slot } },
      create: { userId, slot, itemId: input.itemId }, update: { itemId: input.itemId },
    });
  });
  res.json(await state(userId));
});
