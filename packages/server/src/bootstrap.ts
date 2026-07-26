import {
  ConsoleLogger,
  ILogger,
  ILLMAdapter,
  PackRegistry,
  RunEngine,
  RunEngineConfig,
} from '@project-babel/core';
import {
  ArtifactRepository,
  BranchRepository,
  ContextSnapshotRepository,
  createDatabase,
  DatabaseConnection,
  HandoffRepository,
  PackRegistryRepository,
  ProjectRepository,
  RunLogRepository,
  RunRepository,
  SourceRepository,
} from '@project-babel/storage-sqlite';
import { writingPackManifest } from '@project-babel/pack-writing';

export interface AppContext {
  connection: DatabaseConnection;
  logger: ILogger;
  repos: {
    projects: ProjectRepository;
    artifacts: ArtifactRepository;
    runs: RunRepository;
    runLogs: RunLogRepository;
    snapshots: ContextSnapshotRepository;
    packs: PackRegistryRepository;
    handoffs: HandoffRepository;
    sources: SourceRepository;
    branches: BranchRepository;
  };
  packRegistry: PackRegistry;
  engine: RunEngine;
}

export interface BootstrapOptions {
  dbPath?: string;
  llm: ILLMAdapter;
  logger?: ILogger;
  engineConfig?: Partial<RunEngineConfig>;
}

/**
 * Composition root: opens the database (running migrations), wires every
 * repository into the core engine, and registers the writing pack.
 */
export async function createAppContext(options: BootstrapOptions): Promise<AppContext> {
  const logger = options.logger ?? new ConsoleLogger();
  const connection = createDatabase(options.dbPath ?? ':memory:');
  const { db } = connection;

  const repos = {
    projects: new ProjectRepository(db),
    artifacts: new ArtifactRepository(db),
    runs: new RunRepository(db),
    runLogs: new RunLogRepository(db),
    snapshots: new ContextSnapshotRepository(db),
    packs: new PackRegistryRepository(db),
    handoffs: new HandoffRepository(db),
    sources: new SourceRepository(db),
    branches: new BranchRepository(db),
  };

  const packRegistry = new PackRegistry(repos.packs, logger);
  const registration = await packRegistry.register(writingPackManifest);
  if (!registration.success) {
    throw new Error(`Writing pack failed to register: ${registration.errors.join('; ')}`);
  }

  const engine = new RunEngine({
    projectRepo: repos.projects,
    runRepo: repos.runs,
    artifactRepo: repos.artifacts,
    runLog: repos.runLogs,
    snapshotStore: repos.snapshots,
    packRegistry,
    llm: options.llm,
    logger,
    sourceRepo: repos.sources,
    handoffRepo: repos.handoffs,
    branchRepo: repos.branches,
    config: {
      model: options.engineConfig?.model ?? 'mock',
      temperature: options.engineConfig?.temperature,
      maxTokens: options.engineConfig?.maxTokens,
      tokenBudget: options.engineConfig?.tokenBudget,
    },
  });

  return { connection, logger, repos, packRegistry, engine };
}
