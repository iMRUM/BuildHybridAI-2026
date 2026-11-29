import "./polyfills"; // old phone browsers (camera nodes); no Firebase code runs here
import "./firebase/app"; // must come before everything else Firebase: App Check first
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { AuthProvider } from "./auth/AuthProvider";
import { AppRoutes } from "./App";
import { installCostConsole } from "./inference/cost/ledger";
import { startTheme } from "./ui/shell/theme";
import "./styles.css";

installCostConsole();
startTheme(); // P90: the browser bar follows the saved theme from load

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
);
