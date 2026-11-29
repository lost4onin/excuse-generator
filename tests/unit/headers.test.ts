import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

describe("security headers", () => {
  it("sends HSTS, nosniff, no referrer and geolocation for this origin only", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const headers = Object.fromEntries(
      rules.flatMap((r) => r.headers).map((h) => [h.key.toLowerCase(), h.value]),
    );
    expect(rules.map((r) => r.source)).toEqual(["/:path*"]);
    expect(headers["strict-transport-security"]).toMatch(/max-age=\d{8}/);
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["permissions-policy"]).toContain("geolocation=(self)");
  });
});
