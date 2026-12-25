/* Trust the certificates the operating system trusts, as well as Node's own list.
 * Antivirus web shields (Avast, Kaspersky, ...) and company proxies re-sign HTTPS with a
 * certificate that only the system store knows. Without this, every Wikipedia request fails with
 * "fetch failed" and the game quietly falls back to its backup summaries.
 * Certificate checking stays on. Older Node versions without these functions are left as they are.
 */
"use strict";
const tls = require("tls");
let added = 0;
try {
  if (tls.getCACertificates && tls.setDefaultCACertificates) {
    const own = tls.getCACertificates("default"), system = tls.getCACertificates("system");
    const all = [...new Set([...own, ...system])];
    added = all.length - own.length;
    if (added) tls.setDefaultCACertificates(all);
  }
} catch (e) { /* keep Node's defaults */ }
module.exports = { added };
