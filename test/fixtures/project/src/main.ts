import { label, type State } from "./labels.js";

export function message(state: State): string {
  return `État: ${label(state)}`;
}

interface Row<Value> {
  readonly item: Value;
}

interface Labeled<Value> extends Row<Value> {
  readonly descriptor: { value: Value };
}

export function properties(text: Labeled<string>, count: Labeled<number>) {
  const first = text.item;
  const second = count.item;
  return [first, second, text.item, count.item, text.descriptor, count.descriptor, text.descriptor] as const;
}
