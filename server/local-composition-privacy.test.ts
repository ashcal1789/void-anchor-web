import { afterAll, describe, expect, it, vi } from "vitest";

const previous = { owner: process.env.OWNER_OPEN_ID, isPublic: process.env.COMPOSITION_LAB_PUBLIC };
afterAll(() => {
  if (previous.owner === undefined) delete process.env.OWNER_OPEN_ID; else process.env.OWNER_OPEN_ID = previous.owner;
  if (previous.isPublic === undefined) delete process.env.COMPOSITION_LAB_PUBLIC; else process.env.COMPOSITION_LAB_PUBLIC = previous.isPublic;
  vi.resetModules();
});

// ENV reads process.env at import time, so set it before importing the router.
process.env.OWNER_OPEN_ID = "owner-1";
delete process.env.COMPOSITION_LAB_PUBLIC;
const { appRouter } = await import("./routers");
type TrpcContext = import("./_core/context").TrpcContext;

function ctx(openId: string | null): TrpcContext {
  return {
    user: openId ? { id: 1, openId, email: null, name: null, loginMethod: "manus", role: "user", createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() } : null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => {} } as TrpcContext["res"],
  };
}

describe("composition lab watch mode", () => {
  it("is private by default: strangers and anonymous visitors are refused", async () => {
    for (const who of ["stranger", null]) {
      const caller = appRouter.createCaller(ctx(who));
      await expect(caller.compositionLab.status()).rejects.toThrow(/private/);
      await expect(caller.compositionLab.events({ afterSequence: 0 })).rejects.toThrow(/private/);
      await expect(caller.compositionLab.pulse({ id: "stranger-input", text: "hello" })).rejects.toThrow(/private/);
    }
  });

  it("the owner may read status, and reading never starts the runtime", async () => {
    const status = await appRouter.createCaller(ctx("owner-1")).compositionLab.status();
    expect(status.scope).toBe("isolated-laboratory");
    expect(status.running).toBe(false);
  });
});
