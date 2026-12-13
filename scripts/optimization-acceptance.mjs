export function verifyOptimizationAcceptance(evidence, acceptance) {
  const pointer = requireRecord(
    evidence["pointer"],
    "TypeScript optimization pointer evidence",
  );
  exactJoin(
    pointer["optimizedPointerKeyMapCount"],
    acceptance.pointerKeyMapCount,
    "pointer-key map",
  );
  const dominatingNilChecks = requireRecord(
    pointer["dominatingNilChecks"],
    "TypeScript dominating nil-check evidence",
  );
  exactJoin(
    dominatingNilChecks["eliminatedGuardCount"],
    acceptance.dominatingNilCheckEliminationCount,
    "dominating nil-check elimination",
  );
  const sourcePrimitives = requireRecord(
    evidence["sourcePrimitives"],
    "TypeScript source-primitive evidence",
  );
  exactJoin(
    sourcePrimitives["typeReferenceCount"],
    acceptance.sourcePrimitiveTypeReferenceCount,
    "source-primitive type-reference",
  );
  exactJoin(
    sourcePrimitives["removableImportBindingCount"],
    acceptance.sourcePrimitiveImportBindingCount,
    "source-primitive import-binding",
  );
  const transports = requireRecord(
    evidence["representationTransports"],
    "TypeScript representation transport evidence",
  );
  exactJoin(
    transports["selectedCallCount"],
    acceptance.representationTransportCallCount,
    "representation transport call",
  );
}

function exactJoin(actual, accepted, subject) {
  if (actual !== accepted) {
    throw new Error(
      `TypeScript ${subject} denominator ${String(actual)} differs from accepted ${accepted}`,
    );
  }
}

function requireRecord(value, subject) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${subject} must be an object`);
  }
  return value;
}
