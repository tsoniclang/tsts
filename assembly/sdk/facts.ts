import type {
  CompilerExtension, ExtensionEvidence, ExtensionFactEntry, ExtensionFactKey, ExtensionFactKeyOptions,
  ExtensionFactReader, ExtensionFactResolverCallback, ExtensionFactSubject, PublishedFact, SourceAnalysisFactAccess, SourceFactQueries,
} from "./extension-api.js";
import { snapshotProviderEvidenceArray } from "./evidence.js";

interface Table<Value> {
  readonly entries: WeakMap<ExtensionFactSubject, ExtensionFactEntry<Value>>;
  readonly resolved: WeakSet<ExtensionFactSubject>;
  resolve?: ExtensionFactResolverCallback<Value>;
}

const names = new Set<string>();
const issued = new WeakSet<object>();

class Key<Value> implements ExtensionFactKey<Value> {
  readonly #tables = new WeakMap<object, Table<Value>>();
  readonly extensionId: string;
  readonly name: string;
  readonly id: string;
  readonly snapshot: (value: Value) => Value;
  readonly equals: (left: Value, right: Value) => boolean;

  constructor({ extensionId, name, snapshot, equals = Object.is }: ExtensionFactKeyOptions<Value>) {
    if (typeof extensionId !== "string" || !extensionId || typeof name !== "string" || !name
        || typeof snapshot !== "function" || typeof equals !== "function") {
      throw new TypeError("Invalid extension fact key");
    }
    this.extensionId = extensionId;
    this.name = name;
    this.id = JSON.stringify([extensionId, name]);
    this.snapshot = snapshot;
    this.equals = equals;
  }

  static registered<Value>(key: ExtensionFactKey<Value>): key is Key<Value> {
    return issued.has(key);
  }

  static table<Value>(key: ExtensionFactKey<Value>, revision: object): Table<Value> {
    if (!Key.registered(key)) throw new TypeError("Unregistered extension fact key");
    const known = key.#tables.get(revision);
    if (known) return known;
    const table: Table<Value> = { entries: new WeakMap(), resolved: new WeakSet() };
    key.#tables.set(revision, table);
    return table;
  }
}

export const defineExtensionFactKey = <Value>(options: ExtensionFactKeyOptions<Value>): ExtensionFactKey<Value> => {
  const key = new Key(options);
  if (names.has(key.id)) throw new Error("Extension fact key already defined: " + key.id);
  names.add(key.id);
  issued.add(key);
  return Object.freeze(key);
};

export function snapshotEvidence(evidence: readonly ExtensionEvidence[]) {
  const snapshot = snapshotProviderEvidenceArray(evidence);
  if (snapshot.kind === "invalid") throw new Error("Invalid evidence at " + snapshot.path);
  if (!snapshot.value) throw new TypeError("Missing evidence array");
  return snapshot.value;
}

export function factStore(
  owns: (subject: ExtensionFactSubject) => boolean,
  getVirtualDeclarationDocument: SourceFactQueries["getVirtualDeclarationDocument"],
) {
  const revision = {};
  const inventory = new WeakMap<ExtensionFactSubject, PublishedFact[]>();
  function entry<Value>(subject: ExtensionFactSubject | undefined, key: ExtensionFactKey<Value>) {
    return subject && Key.table(key, revision).entries.get(subject);
  }

  const queries: SourceFactQueries = Object.freeze({
    getFact: <Value>(subject: ExtensionFactSubject | undefined, key: ExtensionFactKey<Value>) => entry(subject, key)?.value,
    getFactEntry: entry,
    getVirtualDeclarationDocument,
    getFacts: (subject: ExtensionFactSubject | undefined) => Object.freeze(subject ? inventory.get(subject) ?? [] : []),
  });

  function reader(owner: CompilerExtension, active: () => boolean): ExtensionFactReader {
    function getEntry<Value>(subject: ExtensionFactSubject | undefined, key: ExtensionFactKey<Value>) {
      if (!active()) throw new Error("Source fact reader is closed");
      if (key.extensionId !== "tsts.provider" && key.extensionId !== owner.identity.id
          && !owner.dependencies?.dependsOn?.includes(key.extensionId)) {
        throw new Error("Undeclared fact dependency: " + key.extensionId);
      }
      return entry(subject, key);
    }
    return Object.freeze({
      getEntry,
      get: <Value>(subject: ExtensionFactSubject | undefined, key: ExtensionFactKey<Value>) => getEntry(subject, key)?.value,
      has: <Value>(subject: ExtensionFactSubject | undefined, key: ExtensionFactKey<Value>) => getEntry(subject, key) !== undefined,
    });
  }

  function writer(owner: CompilerExtension, active: () => boolean, fail: (code: number, message: string) => void) {
    const set: SourceAnalysisFactAccess["set"] = (subject, key, value, evidence = []) => {
      if (!active()) return "sealed";
      if (key.extensionId !== owner.identity.id) {
        fail(9000033, "Fact writer does not own " + key.id);
        return "conflict";
      }
      if (!owns(subject)) {
        fail(9000029, "Fact subject does not belong to this program");
        return "invalid-subject";
      }
      const table = Key.table(key, revision);
      const snapshot = key.snapshot(value);
      const previous = table.entries.get(subject);
      if (previous) {
        if (key.equals(previous.value, snapshot)) return "idempotent";
        fail(9000001, "Conflicting fact " + key.id);
        return "conflict";
      }
      const record = Object.freeze({ key, value: snapshot, evidence: snapshotEvidence(evidence) });
      table.entries.set(subject, record);
      const rows = inventory.get(subject);
      if (rows) rows.push(record);
      else inventory.set(subject, [record]);
      return "inserted";
    };
    return set;
  }

  function register<Value>(key: ExtensionFactKey<Value>, resolve: ExtensionFactResolverCallback<Value>) {
    const table = Key.table(key, revision);
    if (table.resolve) throw new Error("Duplicate fact resolver: " + key.id);
    table.resolve = resolve;
  }

  function resolver<Value>(subject: ExtensionFactSubject, key: ExtensionFactKey<Value>) {
    const table = Key.table(key, revision);
    if (!table.resolve || table.resolved.has(subject)) return undefined;
    if (!owns(subject)) throw new Error("Resolver subject does not belong to this program");
    table.resolved.add(subject);
    return table.resolve;
  }
  return { queries, reader, writer, register, resolver };
}
