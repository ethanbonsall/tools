import { z } from "zod";

// Configure before creating object schemas. Even Zod's feature probe
// invokes Function(), which triggers a CSP report in the browser.
z.config({ jitless: true });

export { z };
