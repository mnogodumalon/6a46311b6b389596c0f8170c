import type { Termine } from './app';

export type EnrichedTermine = Termine & {
  patientName: string;
};
