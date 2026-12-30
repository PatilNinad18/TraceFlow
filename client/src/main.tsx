import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";
import "./styles/design.css";
import "./styles/landing.css";
import "./styles/onboarding.css";
import "./styles/workspace.css";
import "./styles/architecture.css";
import "./styles/responsive.css";
import "./styles/auth.css";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
