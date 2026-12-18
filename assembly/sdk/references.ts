import type { RuntimeSlice } from "@gotots/runtime/slice.js";

export function scope<Internal extends { value: object }, Public extends object>(
  description: string, identity: (location: Internal) => object = location => location.value,
) {
  const issued = new WeakMap<object, Internal>();
  function owns(reference: object): reference is Public {
    return issued.has(reference);
  }
  function publish(location: Internal): Public {
    const reference = identity(location);
    issued.set(reference, location);
    if (!owns(reference)) throw new Error("Failed to register compiler reference");
    return reference;
  }
  function require(reference: Public): Internal {
    const location = issued.get(reference);
    if (!location) throw new TypeError("Expected an exact " + description + " from this program");
    return location;
  }
  return { publish, require, owns };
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
