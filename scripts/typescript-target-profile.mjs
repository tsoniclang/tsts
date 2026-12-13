import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { compareCodeUnits } from "./canonical-order.mjs";
import { readRepresentationTransportContract } from "./representation-transport-contract.mjs";

export async function readTypeScriptTargetProfile(path) {
  const text = await readFile(path, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`TypeScript target profile is not valid JSON: ${errorMessage(error)}`);
  }
  if (!isRecord(parsed)) {
    throw new Error("TypeScript target profile must be an object");
  }
  rejectUnknownKeys(
    parsed,
    new Set([
      "schemaVersion",
      "execution",
      "assembly",
      "optimizations",
      "acceptance",
      "evidence",
    ]),
    "TypeScript target profile",
  );
  if (parsed["schemaVersion"] !== 12) {
    throw new Error("TypeScript target profile schemaVersion must be 12");
  }
  if (parsed["execution"] !== "synchronous") {
    throw new Error("TSTS TypeScript target execution must be 'synchronous'");
  }
  const assembly = parsed["assembly"];
  if (!isRecord(assembly)) {
    throw new Error("TypeScript target profile assembly must be an object");
  }
  rejectUnknownKeys(
    assembly,
    new Set(["modulePackaging", "minification"]),
    "TypeScript target profile assembly",
  );
  if (assembly["modulePackaging"] !== "single-esm") {
    throw new Error(
      "TSTS TypeScript target modulePackaging must be 'single-esm'",
    );
  }
  if (assembly["minification"] !== "full") {
    throw new Error(
      "TSTS TypeScript target minification must be 'full'",
    );
  }
  const optimizations = parsed["optimizations"];
  if (!isRecord(optimizations)) {
    throw new Error("TypeScript target profile optimizations must be an object");
  }
  rejectUnknownKeys(
    optimizations,
    new Set([
      "pointerFlows",
      "scalarProjections",
      "representationProjections",
    ]),
    "TypeScript target profile optimizations",
  );
  assertOptimizationChoice(
    optimizations["pointerFlows"],
    "pointerFlows",
    "location",
  );
  assertOptimizationChoice(
    optimizations["scalarProjections"],
    "scalarProjections",
    "preserve",
  );
  const acceptance = parsed["acceptance"];
  if (!isRecord(acceptance)) {
    throw new Error("TypeScript target profile acceptance must be an object");
  }
  const subjects = new Set(["compiler", "scalar"]);
  rejectUnknownKeys(acceptance, subjects, "TypeScript target profile acceptance");
  for (const subject of subjects) {
    assertAcceptance(acceptance[subject], subject);
  }
  assertOptimizationChoice(
    optimizations["representationProjections"],
    "representationProjections",
    "preserve",
  );
  const representationTransports = await readRepresentationTransportContract(
    path,
    parsed["evidence"],
  );
  const normalized = normalizeJson({
    profile: parsed,
    representationTransports,
  });
  const digest = createHash("sha256")
    .update(JSON.stringify(normalized))
    .digest("hex");
  return Object.freeze({
    digest,
    execution: parsed["execution"],
    assembly: freezeJson(assembly),
    optimizations: freezeJson(optimizations),
    acceptance: freezeJson(acceptance),
    representationTransports,
  });
}

function assertAcceptance(row, subject) {
  const label = `TypeScript target profile acceptance.${subject}`;
  if (!isRecord(row)) {
    throw new Error(`${label} must be an object`);
  }
  const primitiveCounts = ["sourcePrimitiveTypeReferenceCount", "sourcePrimitiveImportBindingCount"];
  const fields = new Set([
    ...primitiveCounts,
    "pointerKeyMapCount",
    "dominatingNilCheckEliminationCount",
    "representationTransportCallCount",
  ]);
  rejectUnknownKeys(row, fields, label);
  for (const name of fields) {
    const value = row[name];
    if (subject === "scalar" && !primitiveCounts.includes(name)) {
      if (value !== 0) throw new Error(`${label}.${name} must be zero`);
    } else if (!Number.isSafeInteger(value) || value <= 0) {
      throw new Error(`${label}.${name} must be a positive safe integer`);
    }
  }
}

function assertOptimizationChoice(value, name, canonical) {
  if (value !== canonical && value !== "closed-direct") {
    throw new Error(
      `TypeScript target optimization '${name}' must be '${canonical}' or 'closed-direct'`,
    );
  }
}

function normalizeJson(value) {
  if (Array.isArray(value)) {
    return value.map(normalizeJson);
  }
  if (!isRecord(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.keys(value)
      .sort(compareCodeUnits)
      .map((key) => [key, normalizeJson(value[key])]),
  );
}

function freezeJson(value) {
  if (Array.isArray(value)) {
    return Object.freeze(value.map(freezeJson));
  }
  if (!isRecord(value)) {
    return value;
  }
  return Object.freeze(Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, freezeJson(entry)]),
  ));
}

function rejectUnknownKeys(value, allowed, subject) {
  const unexpected = Object.keys(value).find((key) => !allowed.has(key));
  if (unexpected !== undefined) {
    throw new Error(`${subject} has unsupported field '${unexpected}'`);
  }
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
