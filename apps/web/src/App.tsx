import { RouterProvider } from "react-router-dom";
import { AccountProvider } from "./app/AccountProvider";
import { ToastProvider } from "./app/ToastProvider";
import { router } from "./app/router";

export function App() {
  return (
    <AccountProvider>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </AccountProvider>
  );
}
