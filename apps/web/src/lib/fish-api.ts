import { apiRequest } from "./api";

export type Item = { id: string; name: string; description: string; price: number; preview: string; slot: string };
export type FishState = {
  fish: { name: string; animation: boolean; sound: boolean; environment: string; feeds: number };
  inventory: Record<string, number>;
  equipment: Record<string, string>;
  balance: number;
  items: Item[];
};

export const getFish = () => apiRequest<FishState>("/fish");
export const changeFish = (path: string, body: unknown) =>
  apiRequest<FishState>("/fish" + path, { method: path ? "POST" : "PATCH", body });
