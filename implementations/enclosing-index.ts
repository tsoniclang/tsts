export function createEnclosingIndexes() {
  const head = Symbol("enclosing");

  interface Entry {
    readonly owner: object;
    readonly next: Entry | undefined;
  }

  interface Anchor {
    [head]?: Entry;
  }

  return function index<Key extends object, Parent>() {
    interface Link extends Entry {
      parent: Parent;
    }

    const owner = {};

    function owns(entry: Entry): entry is Link {
      return entry.owner === owner;
    }

    function find(entry: Entry | undefined): Link | undefined {
      while (entry !== undefined) {
        if (owns(entry)) return entry;
        entry = entry.next;
      }
      return undefined;
    }

    return {
      get(key: Key & Anchor): Parent | undefined {
        return find(key[head])?.parent;
      },

      set(key: Key & Anchor, parent: Parent): void {
        const first = key[head];
        const found = find(first);
        if (found === undefined) {
          const link: Link = { owner, parent, next: first };
          key[head] = link;
        } else {
          found.parent = parent;
        }
      },
    };
  };
}
