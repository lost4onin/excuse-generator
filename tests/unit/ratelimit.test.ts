import { describe, expect, it } from "vitest";
import {
  clientIp,
  clientKey,
  createLimiter,
  memoryStore,
  type CounterStore,
} from "@/lib/ratelimit";

const limits = { perMinute: 2, perDay: 3, dailyBudget: 2 };

function clockAt(start: number) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

const local = (now: () => number) => ({ clients: memoryStore(now), budget: memoryStore(now) });

const broken: CounterStore = { incr: () => Promise.reject(new Error("down")) };

describe("createLimiter", () => {
  it("keeps the daily budget when a flood of clients fills their store", async () => {
    const clock = clockAt(0);
    const stores = { clients: memoryStore(clock.now, 3), budget: memoryStore(clock.now, 3) };
    const limiter = createLimiter(stores, clock.now, limits);
    expect(await limiter.takeBudget()).toBe(true);
    expect(await limiter.takeBudget()).toBe(true);
    for (let i = 0; i < 10; i++) await limiter.check(`client-${String(i)}`);
    expect(await limiter.takeBudget()).toBe(false);
  });

  it("allows up to the per-minute limit, then asks to wait for the next minute", async () => {
    const clock = clockAt(Date.UTC(2026, 10, 27, 9, 0, 30));
    const limiter = createLimiter(local(clock.now), clock.now, limits);
    expect(await limiter.check("a")).toEqual({ allowed: true });
    expect(await limiter.check("a")).toEqual({ allowed: true });
    expect(await limiter.check("a")).toEqual({ allowed: false, retryAfterSeconds: 30 });
    expect(await limiter.check("b")).toEqual({ allowed: true });
  });

  it("enforces the daily cap across minutes", async () => {
    const clock = clockAt(Date.UTC(2026, 10, 27, 23, 0, 0));
    const limiter = createLimiter(local(clock.now), clock.now, limits);
    for (let i = 0; i < 3; i++) {
      expect((await limiter.check("a")).allowed).toBe(true);
      clock.advance(60_000);
    }
    expect(await limiter.check("a")).toEqual({ allowed: false, retryAfterSeconds: 3420 });
    clock.advance(3600_000);
    expect((await limiter.check("a")).allowed).toBe(true);
  });

  it("spends the global budget and resets it the next UTC day", async () => {
    const clock = clockAt(Date.UTC(2026, 10, 27, 12));
    const limiter = createLimiter(local(clock.now), clock.now, limits);
    expect(await limiter.takeBudget()).toBe(true);
    expect(await limiter.takeBudget()).toBe(true);
    expect(await limiter.takeBudget()).toBe(false);
    clock.advance(86_400_000);
    expect(await limiter.takeBudget()).toBe(true);
  });

  it("lets requests through but closes the budget when the store is down", async () => {
    const limiter = createLimiter({ clients: broken, budget: broken }, () => 0, limits);
    expect(await limiter.check("a")).toEqual({ allowed: true });
    expect(await limiter.takeBudget()).toBe(false);
  });
});

describe("memoryStore", () => {
  it("expires keys and stays within its key cap", async () => {
    const clock = clockAt(0);
    const store = memoryStore(clock.now, 2);
    expect(await store.incr("x", 1000)).toBe(1);
    expect(await store.incr("x", 1000)).toBe(2);
    clock.advance(1000);
    expect(await store.incr("x", 1000)).toBe(1);
    await store.incr("y", 1000);
    await store.incr("z", 1000);
    // "x" was the oldest live key and got dropped to make room.
    expect(await store.incr("x", 1000)).toBe(1);
  });
});

describe("client identity", () => {
  it("prefers x-real-ip, then the first forwarded address", () => {
    expect(clientIp(new Headers({ "x-real-ip": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe(
      "198.51.100.1",
    );
    expect(clientIp(new Headers())).toBe("unknown");
  });

  it("groups an IPv6 client by its /64 and unwraps mapped IPv4", () => {
    const ip = (v: string) => clientIp(new Headers({ "x-real-ip": v }));
    expect(ip("2001:db8:0a:1::5")).toBe("2001:db8:a:1::/64");
    expect(ip("2001:DB8:a:1:ffff:2:3:4")).toBe("2001:db8:a:1::/64");
    expect(ip("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ip("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
    expect(ip("::ffff:192.0.2.7")).toBe("192.0.2.7");
  });

  it("hashes the address with a salt and never returns it raw", async () => {
    const a = await clientKey("203.0.113.9", "s1");
    expect(a).toMatch(/^[0-9a-f]{24}$/);
    expect(a).not.toContain("203");
    expect(await clientKey("203.0.113.9", "s1")).toBe(a);
    expect(await clientKey("203.0.113.9", "s2")).not.toBe(a);
  });
});
