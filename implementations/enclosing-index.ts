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

    function find(key: Key & Anchor): Link | undefined {
      for (let entry = key[head]; entry !== undefined; entry = entry.next) {
        if (owns(entry)) return entry;
      }
      return undefined;
    }

    return {
      get(key: Key & Anchor): Parent | undefined {
        return find(key)?.parent;
      },

      set(key: Key & Anchor, parent: Parent): void {
        const found = find(key);
        if (found === undefined) {
          const link: Link = { owner, parent, next: key[head] };
          key[head] = link;
        } else {
          found.parent = parent;
        }
      },
    };
  };
}
