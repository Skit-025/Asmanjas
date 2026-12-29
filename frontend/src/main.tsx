import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/lora/400.css";
import "@fontsource/lora/600.css";
import "@fontsource/lora/700.css";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactNode, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App.tsx";
import { getErrorMessage } from "./api/client.ts";
import { ErrorBoundary } from "./components/common/ErrorBoundary.tsx";
import { AuthProvider } from "./context/AuthContext.tsx";
import { MusicPlayerProvider } from "./context/MusicPlayerContext.tsx";
import { ThemeProvider } from "./context/ThemeContext.tsx";
import { ToastProvider, useToast } from "./context/ToastContext.tsx";
import "./index.css";

function QueryProvider({ children }: { children: ReactNode }) {
  const { showToast } = useToast();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error) => {
            showToast(getErrorMessage(error), "error");
          },
        }),
        mutationCache: new MutationCache({
          onError: (error) => {
            showToast(getErrorMessage(error), "error");
          },
        }),
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <QueryProvider>
            <BrowserRouter
              future={{
                v7_startTransition: true,
                v7_relativeSplatPath: true,
              }}
            >
              <AuthProvider>
                <MusicPlayerProvider>
                  <App />
                </MusicPlayerProvider>
              </AuthProvider>
            </BrowserRouter>
          </QueryProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </StrictMode>
);
