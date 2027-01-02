import { runtimeConfig } from "@localidad/api-sdk";
import { warm3D } from "@localidad/map-kit";
import { Account, isLite, startLite, watchPace } from "@localidad/site-kit";
import { Telemetry } from "@localidad/telemetry-sdk";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

startLite();
if (!isLite()) warm3D();
addEventListener("rl:mapa-3d", watchPace, { once: true });

const telemetry = new Telemetry(runtimeConfig().apiUrl, "portal");
telemetry.start();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App account={new Account(telemetry, "portal")} telemetry={telemetry} />
  </StrictMode>,
);

// El telón se levanta con el nombre ya leído y el mapa pintado, o a los tres segundos.
const curtain = document.getElementById("entrada");
if (curtain) {
  const start = performance.now();
  const lift = () => {
    const wait = Math.max(0, 1750 - (performance.now() - start));
    setTimeout(() => {
      curtain.classList.add("fuera");
      setTimeout(() => curtain.remove(), 900);
    }, wait);
  };
  addEventListener("rl:mapa", lift, { once: true });
  setTimeout(lift, 3000);
}

// Instalable y con la última lista a mano cuando se va la señal.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
