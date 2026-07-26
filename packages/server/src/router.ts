import { initTRPC } from '@trpc/server';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { TextSearchTool } from '@project-babel/tool-layer';
import { AppContext } from './bootstrap';

const t = initTRPC.context<AppContext>().create();

const publicProcedure = t.procedure;

const projectRouter = t.router({
  list: publicProcedure.query(({ ctx }) => ctx.repos.projects.list()),

  get: publicProcedure
    .input(z.object({ id: z.string() }))
    .query(({ ctx, input }) => ctx.repos.projects.findById(input.id)),

  create: publicProcedure
    .input(
      z.object({
        name: z.string().min(1),
        primaryPackId: z.string().default('writing'),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      const project = {
        id: uuidv4(),
        name: input.name,
        primaryPackId: input.primaryPackId,
        enabledPackIds: [input.primaryPackId],
        config: {},
        createdAt: now,
        updatedAt: now,
      };
      await ctx.repos.projects.create(project);
      return project;
    }),
});

const packRouter = t.router({
  list: publicProcedure.query(({ ctx }) => ctx.packRegistry.listEnabledPacks()),
});

const runRouter = t.router({
  start: publicProcedure
    .input(
      z.object({
        projectId: z.string(),
        workflowId: z.string(),
        userRequest: z.string().min(1),
      })
    )
    .mutation(({ ctx, input }) => ctx.engine.startRun(input)),

  get: publicProcedure
    .input(z.object({ runId: z.string() }))
    .query(({ ctx, input }) => ctx.engine.getRun(input.runId)),

  listByProject: publicProcedure
    .input(z.object({ projectId: z.string() }))
    .query(({ ctx, input }) => ctx.repos.runs.listByProject(input.projectId)),

  steps: publicProcedure
    .input(z.object({ runId: z.string() }))
    .query(({ ctx, input }) => ctx.repos.runs.getSteps(input.runId)),

  approve: publicProcedure
    .input(z.object({ runId: z.string(), feedback: z.string().optional() }))
    .mutation(({ ctx, input }) => ctx.engine.approve(input.runId, input.feedback)),

  reject: publicProcedure
    .input(z.object({ runId: z.string(), feedback: z.string().min(1) }))
    .mutation(({ ctx, input }) => ctx.engine.reject(input.runId, input.feedback)),

  submitInput: publicProcedure
    .input(z.object({ runId: z.string(), content: z.string().min(1) }))
    .mutation(({ ctx, input }) =>
      ctx.engine.submitInput(input.runId, { content: input.content })
    ),

  suspend: publicProcedure
    .input(z.object({ runId: z.string() }))
    .mutation(({ ctx, input }) => ctx.engine.suspend(input.runId)),

  resume: publicProcedure
    .input(z.object({ runId: z.string() }))
    .mutation(({ ctx, input }) => ctx.engine.resume(input.runId)),

  rewind: publicProcedure
    .input(
      z.object({
        runId: z.string(),
        targetStepDefId: z.string(),
        feedback: z.string().optional(),
      })
    )
    .mutation(({ ctx, input }) =>
      ctx.engine.rewind(input.runId, input.targetStepDefId, input.feedback)
    ),

  branch: publicProcedure
    .input(
      z.object({
        runId: z.string(),
        targetStepDefId: z.string(),
        branchName: z.string().optional(),
      })
    )
    .mutation(({ ctx, input }) =>
      ctx.engine.branchAndRewind(input.runId, input.targetStepDefId, input.branchName)
    ),
});

const runLogRouter = t.router({
  list: publicProcedure
    .input(
      z.object({
        runId: z.string(),
        stepId: z.string().optional(),
        action: z.string().optional(),
      })
    )
    .query(({ ctx, input }) => ctx.repos.runLogs.query(input)),
});

const artifactRouter = t.router({
  /** All artifacts of a project, grouped by type (driven by the project's pack). */
  listByProject: publicProcedure
    .input(z.object({ projectId: z.string() }))
    .query(async ({ ctx, input }) => {
      const project = await ctx.repos.projects.findById(input.projectId);
      if (!project) return [];
      const pack = await ctx.packRegistry.getPack(project.primaryPackId);
      if (!pack) return [];

      const result = [];
      for (const typeDef of pack.artifactTypes) {
        const artifacts = await ctx.repos.artifacts.findByProjectAndType(
          input.projectId,
          typeDef.id
        );
        for (const artifact of artifacts) {
          result.push({ ...artifact, typeName: typeDef.name });
        }
      }
      return result;
    }),

  versions: publicProcedure
    .input(z.object({ artifactId: z.string() }))
    .query(({ ctx, input }) => ctx.repos.artifacts.getVersionHistory(input.artifactId)),
});

const searchRouter = t.router({
  text: publicProcedure
    .input(
      z.object({
        projectId: z.string(),
        query: z.string().min(1),
        limit: z.number().int().positive().max(100).optional(),
      })
    )
    .query(({ ctx, input }) => {
      const tool = new TextSearchTool({
        all: (sql: string, ...args: unknown[]) =>
          ctx.connection.sqlite.prepare(sql).all(...args),
      });
      return tool.execute(input);
    }),
});

export const appRouter = t.router({
  health: publicProcedure.query(() => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }),
  project: projectRouter,
  pack: packRouter,
  run: runRouter,
  runLog: runLogRouter,
  artifact: artifactRouter,
  search: searchRouter,
});

export type AppRouter = typeof appRouter;

/** For integration tests and in-process callers. */
export const createCaller = t.createCallerFactory(appRouter);
