import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const { modules } = JSON.parse(
  await readFile("implementations/callables/implementations.lock.json", "utf8"),
);
const contract = modules.find(module => module.source === "tsts/core-hotpaths.ts");

test("core hot paths declare their bounded internal algorithm envelope", () => {
  assert.equal(contract.equivalenceEnvelope.kind, "internal-algorithm");
  assert.deepEqual(
    contract.callables.map((callable) => callable.export),
    ["arenaNew", "linkStoreGet"],
  );
  assert.deepEqual(
    contract.callables.map(callable => callable.operations),
    [["zero:T"], ["map_construct:s.entries", "zero:V"]],
  );
  assert.ok(
    contract.equivalenceEnvelope.preservedObservables.some((observable) =>
      observable.includes("nil Arena or LinkStore receiver")
    ),
  );
  assert.ok(
    contract.equivalenceEnvelope.evidence.some((entry) =>
      entry.includes("Native-Go versus generated-TypeScript nil-receiver")
    ),
  );
});

test("checker links replace the exact node and symbol file, with a zero operation only for Get", () => {
  const links = modules.find(module => module.source === "tsts/checker-links.ts");
  assert.equal(links.goFile, "links.go");
  assert.equal(links.equivalenceEnvelope.kind, "internal-algorithm");
  assert.deepEqual(
    links.callables.map(callable => [callable.export, callable.operations]),
    ["Node", "Symbol"].flatMap(name => [
      [`get${name}Link`, ["zero:V"]],
      [`has${name}Link`, undefined],
      [`tryGet${name}Link`, undefined],
    ]),
  );
});
