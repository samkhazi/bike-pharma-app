import { staffStart } from "./staff";

// A staff member signed in on this phone: the ERP opens straight away, without even loading the customer screens
// (staff.ts). Everyone else gets the customer app (start.tsx).
if (!staffStart()) void import("./start");
