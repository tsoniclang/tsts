import { label, type State } from "./labels.js";

export function message(state: State): string {
  return `État: ${label(state)}`;
}
