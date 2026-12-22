import { z } from "zod";
import { router, publicProcedure } from "./_core/trpc";
import { localCompositionRuntime, LAB_SETTINGS } from "./local-composition-runtime";

/** These queries never wake or advance the laboratory. */
export const localCompositionRouter = router({
  status: publicProcedure.query(() => localCompositionRuntime.status()),
  events: publicProcedure
    .input(z.object({ afterSequence: z.number().int().min(0).default(0) }))
    .query(({ input }) => localCompositionRuntime.eventsSince(input.afterSequence)),
  pulse: publicProcedure
    .input(z.object({
      id: z.string().min(8).max(96),
      text: z.string().min(1).max(LAB_SETTINGS.inputTransportCharacters),
    }))
    .mutation(({ input }) => localCompositionRuntime.receiveInput(input.id, input.text)),
});
