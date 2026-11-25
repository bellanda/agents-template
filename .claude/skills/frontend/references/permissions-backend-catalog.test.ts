// @vitest-environment node
/**
 * Every permission the front checks must exist in the backend catalog. A name no role grants makes
 * `can()` false for everyone but the superuser, silently: in emporion (2026-10-15 to 2026-11-24)
 * the inbox asked `whatsapp:read` while the backend only has `conversation:read`, so every
 * attendant and owner was bounced from /chat. Shared test (padrão da frota), byte-identical.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { PERMISSIONS } from "@/lib/auth/permissions";

const BACKEND_CATALOG = readFileSync(
  new URL("../../../../../backend/src/api/models/auth/permission_scope_jsonb.py", import.meta.url),
  "utf8"
);
const BACKEND_PERMISSIONS = new Set(
  [...BACKEND_CATALOG.matchAll(/permission="([a-z_]+(?::[a-z_]+)+)"/g)].map((match) => match[1])
);

describe("front permissions vs backend catalog", () => {
  it("reads the backend catalog", () => {
    expect(BACKEND_PERMISSIONS.size).toBeGreaterThan(0);
  });

  it.each(Object.entries(PERMISSIONS))("%s = %s exists in the backend", (_key, permission) => {
    expect(BACKEND_PERMISSIONS.has(permission)).toBe(true);
  });
});
