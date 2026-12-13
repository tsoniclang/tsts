const labels = { ready: "Prêt", failed: "Échec" } as const;

export type State = keyof typeof labels;

export function label<Key extends State>(state: Key): (typeof labels)[Key] {
  return labels[state];
}
