import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { staffStart } from "./staff";
import "./styles.css";

// a staff member signed in on this phone: the ERP opens straight away instead of the customer screens (staff.ts)
if (!staffStart()) {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
