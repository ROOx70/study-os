import { apiRequest } from "./api";

export type Announcement = {
  id: string;
  title: string;
  body: string;
  pinnedAt: string | null;
  createdAt: string;
  updatedAt: string;
  revision: number;
  read: boolean;
};

export type Announcements = { items: Announcement[]; unread: number; more: boolean };
export const getAnnouncements = (page = 1) => apiRequest<Announcements>("/announcements?page=" + page);
export const readAnnouncement = (item: Announcement) =>
  apiRequest("/announcements/" + item.id + "/read", { method: "POST", body: { revision: item.revision } });

export const publishAnnouncement = (title: string, body: string, pinned: boolean) =>
  apiRequest("/admin/announcements", { method: "POST", body: { title, body, pinned } });

type Action = { action: "edit"; title: string; body: string } | { action: "delete" } | { action: "pin"; pinned: boolean };
export const changeAnnouncement = (item: Announcement, action: Action) =>
  apiRequest("/admin/announcements/" + item.id + "/actions", { method: "POST", body: { ...action, revision: item.revision } });

export function announcementDate(item: Announcement) {
  return new Date(item.createdAt).toLocaleString("zh-CN", { hour12: false }) + (item.revision > 1 ? " · 已编辑" : "");
}
