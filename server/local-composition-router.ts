import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { router, publicProcedure } from "./_core/trpc";
import { ENV } from "./_core/env";
import { localCompositionRuntime, LAB_SETTINGS } from "./local-composition-runtime";

/**
 * Watch mode: the lab is visible only to the site owner (OWNER_OPEN_ID) unless
 * COMPOSITION_LAB_PUBLIC=1. The runtime keeps running server-side regardless of
 * attendance; this gate only limits who can read or offer to it.
 */
const labProcedure = publicProcedure.use(({ ctx, next }) => {
  if (process.env.COMPOSITION_LAB_PUBLIC === "1") return next();
  const owner = ENV.ownerOpenId;
  if (!owner || ctx.user?.openId !== owner) {
    throw new TRPCError({ code: "FORBIDDEN", message: "This laboratory is private." });
  }
  return next();
});

/** These queries never wake or advance the laboratory. */
export const localCompositionRouter = router({
  status: labProcedure.query(() => localCompositionRuntime.status()),
  events: labProcedure
    .input(z.object({ afterSequence: z.number().int().min(0).default(0) }))
    .query(({ input }) => localCompositionRuntime.eventsSince(input.afterSequence)),
  pulse: labProcedure
    .input(z.object({
      id: z.string().min(8).max(96),
      text: z.string().min(1).max(LAB_SETTINGS.inputTransportCharacters),
    }))
    .mutation(({ input }) => localCompositionRuntime.receiveInput(input.id, input.text)),
});
