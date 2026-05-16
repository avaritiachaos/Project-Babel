import { create } from 'zustand';

interface Project {
  id: string;
  name: string;
  primaryPackId: string;
  enabledPackIds: string[];
  config: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

interface ProjectState {
  projects: Project[];
  selectedProject: Project | null;
  setProjects: (projects: Project[]) => void;
  setSelectedProject: (project: Project | null) => void;
}

export const useProjectStore = create<ProjectState>((set) => ({
  projects: [],
  selectedProject: null,
  setProjects: (projects) => set({ projects }),
  setSelectedProject: (project) => set({ selectedProject: project }),
}));