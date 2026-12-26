import { runtimeConfig } from "@localidad/api-sdk";
import { Telemetry } from "@localidad/telemetry-sdk";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Portal } from "./Portal";
import "./styles.css";

const telemetry = new Telemetry(runtimeConfig().apiUrl, "portal");
telemetry.start();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Portal telemetry={telemetry} />
  </StrictMode>,
);
