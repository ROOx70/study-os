import { RouterProvider } from "react-router-dom";
import { PreviewProvider } from "./app/PreviewProvider";
import { ToastProvider } from "./app/ToastProvider";
import { router } from "./app/router";

export function App() {
  return (
    <PreviewProvider>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </PreviewProvider>
  );
}
