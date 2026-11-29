// Categorical series colors, dark-surface steps, fixed order (validated set).
// Color follows the entity (cluster_id / area slot), never its rank on screen.
export const SERIES = [
  "#338ced", // blue
  "#e76624", // orange
  "#00a888", // aqua
  "#d28e05", // yellow
  "#e24d8b", // magenta
  "#0aac23", // green
  "#9887ef", // violet
  "#eb6263", // red
] as const;

export function seriesColor(id: number): string {
  return SERIES[((id % SERIES.length) + SERIES.length) % SERIES.length];
}

export const PULSE = "#d0ff4f";
export const SURFACE = "#11131a";
