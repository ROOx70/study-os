import { apiRequest } from "./api";

export type Wallet = {
  balance: number;
  spent: number;
  earned: number;
  active: { id: string; answered: number } | null;
};

export type Entry = {
  id: string;
  reason: string;
  delta: number;
  before: number;
  after: number;
  createdAt: string;
};
export const getWallet = () => apiRequest<Wallet>("/points");
export const startGroup = () => apiRequest<{ sessionId: string }>("/points/groups", { method: "POST", body: {} });
export const getEntries = (cursor?: string) => apiRequest<{ rows: Entry[]; next: string | null }>(
  "/points/transactions" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
);
