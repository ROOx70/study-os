import { Navigate, Outlet, useLocation } from "react-router-dom";
import { BrandLoader } from "../components/Brand";
import { useAccount } from "./AccountProvider";

export function RequireAuth() {
  const { status } = useAccount();
  const location = useLocation();

  if (status === "loading") {
    return (
      <div className="min-h-screen bg-paper text-ink">
        <BrandLoader fullHeight label="正在打开你的学习空间…" />
      </div>
    );
  }
  if (status !== "authenticated" && status !== "guest") {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}

export function GuestOnly() {
  const { status } = useAccount();

  if (status === "loading") {
    return (
      <div className="min-h-screen bg-paper text-ink">
        <BrandLoader fullHeight label="正在确认登录状态…" />
      </div>
    );
  }
  if (status === "authenticated") return <Navigate to="/app" replace />;
  return <Outlet />;
}
