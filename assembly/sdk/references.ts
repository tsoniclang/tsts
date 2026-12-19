import type { RuntimeSlice } from "@gotots/runtime/slice.js";

export interface ReferenceParent<Internal> {
  readonly lookup: (reference: object) => Internal | undefined;
  readonly pool: WeakMap<object, object>;
}

export function scope<Internal extends { value: object }, Public extends object>(
  description: string, identity: (location: Internal) => object = location => location.value,
  input?: ReferenceParent<Internal>, pool = input?.pool ?? new WeakMap<object, object>(),
) {
  const issued = new WeakMap<object, Internal>();
  function lookup(reference: object): Internal | undefined {
    return issued.get(reference) ?? input?.lookup(reference);
  }
  function owns(reference: object): reference is Public {
    return lookup(reference) !== undefined;
  }
  function published(location: Internal): Public | undefined {
    const reference = pool.get(identity(location));
    return reference && owns(reference) ? reference : undefined;
  }
  function publish(location: Internal): Public {
    const key = identity(location);
    let reference = pool.get(key);
    if (!reference) {
      reference = Object.freeze({});
      pool.set(key, reference);
    }
    if (owns(reference)) return reference;
    issued.set(reference, location);
    if (!owns(reference)) throw new Error("Failed to register compiler reference");
    return reference;
  }
  function require(reference: Public): Internal {
    const location = lookup(reference);
    if (!location) throw new TypeError("Expected an exact " + description + " from this program");
    return location;
  }
  return { publish, published, require, owns, lookup, pool };
}

export function collect<Value>(list: RuntimeSlice<Value | undefined>): Value[] {
  const result: Value[] = [];
  for (let index = 0; index < list.length; index++) {
    const item = list.get(index);
    if (item === undefined) throw new Error("Missing compiler list entry");
    result.push(item);
  }
  return result;
}
