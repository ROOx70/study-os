import { Router } from "express";
import { parseOrThrow } from "../../lib/validation";
import { requireAuth } from "../../middleware/auth";
import { getAccountForUser, updatePreferences, updateProfile } from "../auth/service";
import { preferencesUpdateSchema, profileUpdateSchema } from "../auth/schemas";

const router = Router();

router.use(requireAuth);

router.get("/", async (req, res) => {
  const account = await getAccountForUser(req.auth!.userId);
  res.json({ account });
});

router.patch("/profile", async (req, res) => {
  const input = parseOrThrow(profileUpdateSchema, req.body);
  const account = await updateProfile(req.auth!.userId, input);
  res.json({ account });
});

router.patch("/preferences", async (req, res) => {
  const input = parseOrThrow(preferencesUpdateSchema, req.body);
  const account = await updatePreferences(req.auth!.userId, input);
  res.json({ account });
});

export const accountRouter = router;
