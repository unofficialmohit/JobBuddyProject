import { create } from 'zustand';

type Picked = { id: string; title: string; company: string };

/** Jobs picked for drafting emails. UI state only: it survives filter changes, not a reload. */
type SelectionState = {
  jobs: Record<string, Picked>;
  toggle: (job: Picked) => void;
  clear: () => void;
};

export const useJobSelection = create<SelectionState>(set => ({
  jobs: {},
  toggle: job =>
    set(state => {
      const jobs = { ...state.jobs };
      if (jobs[job.id]) delete jobs[job.id];
      else jobs[job.id] = job;
      return { jobs };
    }),
  clear: () => set({ jobs: {} }),
}));
