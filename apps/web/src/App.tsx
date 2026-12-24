import { RouterProvider } from "react-router-dom";
import { AccountProvider } from "./app/AccountProvider";
import { ToastProvider } from "./app/ToastProvider";
import { router } from "./app/router";
import { FeedbackProvider } from "./features/feedback/FeedbackProvider";

export function App() {
  return (
    <AccountProvider>
      <ToastProvider>
        <FeedbackProvider>
          <RouterProvider router={router} />
        </FeedbackProvider>
      </ToastProvider>
    </AccountProvider>
  );
}
