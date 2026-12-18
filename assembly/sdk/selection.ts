import type { Acquisition, Node, SelectionQuery } from "./api.js";

export function selectionQuery<Value>(
  select: <Stop>(node: Node | undefined, admit: () => Stop | null) => Acquisition<Value, Stop>,
): SelectionQuery<Value> {
  function read<Stop>(node: Node | undefined, admit: () => Stop | null): Acquisition<Value, Stop>;
  function read(node: Node | undefined): Value | undefined;
  function read<Stop>(node: Node | undefined, admit?: () => Stop | null) {
    if (admit) return select(node, admit);
    const result = select(node, () => null);
    return result.kind === "complete" ? result.value : undefined;
  }
  return read;
}
