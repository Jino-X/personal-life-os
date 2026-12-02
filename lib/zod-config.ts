import { z } from "zod";

// Zod 4 probes `new Function` to enable its JIT. The app's Content-Security-
// Policy forbids eval, so opt out of the probe (and the CSP violation it logs).
z.config({ jitless: true });
