import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { oracleRouter } from "./oracle-router";
import { oracleGravityRouter } from "./oracle-gravity-router";
import { youtubeRouter } from "./youtube-router";
import { companionRouter } from "./companion-router";
import { letterRouter } from "./letter-router";
import { fieldRouter } from "./field-router";
import { localCompositionRouter } from "./local-composition-router";

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  oracle: oracleRouter,
  oracleGravity: oracleGravityRouter,
  youtube: youtubeRouter,
  companion: companionRouter,
  letter: letterRouter,
  field: fieldRouter,
  compositionLab: localCompositionRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

export type AppRouter = typeof appRouter;
