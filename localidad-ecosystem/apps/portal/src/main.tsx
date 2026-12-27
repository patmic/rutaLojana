import { runtimeConfig } from "@localidad/api-sdk";
import { Account } from "@localidad/site-kit";
import { Telemetry } from "@localidad/telemetry-sdk";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const telemetry = new Telemetry(runtimeConfig().apiUrl, "portal");
telemetry.start();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App account={new Account(telemetry, "portal")} telemetry={telemetry} />
  </StrictMode>,
);

// Instalable y con la última lista a mano cuando se va la señal.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
