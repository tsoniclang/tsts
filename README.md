# TSTS

TSTS is the TypeScript compiler generated from Microsoft's pinned TS-Go source
by the pinned GoToTS compiler.

This repository owns reproducible product assembly:

- the exact TS-Go and GoToTS revisions;
- the selected Go build and translation profile;
- certified product-specific implementations;
- differential runtime and performance certification;
- guarded generation, strict typechecking, runtime replay, and artifact evidence
  under `.temp/`.

Canonical GoToTS output is first checked by pinned TSTS. The pinned TypeScript
target then transforms that exact TS-Go AST using finalized marker facts, and a
pinned Go TS-Go adapter prints the transformed AST. The target declares its
runtime package; this repository resolves that exact package from its pinned
local submodule without publishing or inventing a second runtime contract.
Bootstrap tools run from one isolated package graph containing exactly one
TSTS package, so the checker, fact owners, target transformer, and AST encoder
share node and symbol identity.

Generated TypeScript and JavaScript are transient build and validation
artifacts under `.temp/`. They are never hand-edited or committed; their exact
manifests, logs, and guarded transaction evidence remain inspectable locally.

The selected product uses GoToTS's one fixed synchronous serial execution
contract. The TypeScript target performs pointer, scalar, and representation
lowering only; it does not run a post-generation effect analysis or repair
callable execution. Any provider-facing asynchronous contract and any reached
operation that would require suspension fail before publication. In project
builds, the certified schedule finishes builders before collecting their
results in report order. The generated compiler still owns graph ordering,
building, cleaning, diagnostics and incremental state.

Required target-neutral primitive facts are concretized by exact checked-node
identity (`int64` to `bigint`, narrower numeric primitives to `number`, and so
on). This is not spelling recognition: an unrelated local alias with the same
name remains unchanged, and the selected marker import must be absent from the
strictly checked target output.

## Checked source

After `bash scripts/check.sh`, the package root exports `checkProject` from
`dist/index.js`. It runs the generated compiler in process against the supplied
files, compiler options or configuration, and library selection. The CLI and SDK
are built from the same generated modules. Importing the SDK does not run the
CLI. Use the returned program's queries with that program's own nodes, symbols
and types; source ranges are UTF-16 offsets into the original JavaScript text.

Pass source analyzers in `extensions`. Their typed fact keys, diagnostics and
queries refer to the same checked program. `createSourceSemanticsExtension`
associates primitive and marker declarations with resolved exports. A matching
function signature alone is not a registration. On a name with both a type
and a value role, read `sourceMarkerFactKey` at the selected occurrence.
See `test/semantics-contract.mjs` for physical packages, aliases and re-exports.

Use the file's `typeShape` and `checker` for type and operation queries.
`getResolvedCallInfo` keeps authored arguments separate from effective spread
bindings and instantiated formals. The call, property and element queries take
an optional admission callback: with it the answer distinguishes completion,
unavailability and the caller's exact refusal. Use the checked selection rather
than resolving a call a second time. See `test/operations-contract.mjs` for
pointer, field, attribute, value and argument facts.

An extension can register a complete declaration provider during initialization.
Resolve modules through the compiler, obtain the selected provider document
with `getProviderDocument(file)` and read `providerVirtualDeclarationFactKey`
on the checked export symbol. See `test/providers-contract.mjs`.

`createTargetAst` transforms and encodes syntax from that program for the
pinned printer. Generated nodes belong to the transformation, not the source
checker. See `test/printing-contract.mjs`. The build still requires its pinned
bootstrap inputs.

## Build

Select the bootstrap inputs explicitly before building. The compiler source
is Microsoft/TypeScript at `9cb19ed126c7a88004cb64ef52b2ecbf26f56b42`;
the selected toolchain is the Linux amd64 build of golang/go at
`8b66a5f5102d116d51deb9fcf0619e908ec192ac` (Go 1.28 development).
Use a distribution root, not a Git worktree. The callable source identity
covers the complete sealed Go root, not just the version or executable.
A different build requires fresh source identities and recertification.

```sh
export TSTS_GO_BUILDER=/path/to/go-8b66a5f5/bin/go
export TSTS_GO_MODULE_CACHE=/path/to/populated/go-module-cache
export TSTS_NODE_BUILDER="$(command -v node)"
export TSTS_NPM_CLI="$(readlink -f "$(command -v npm)")"
export TSTS_HOST_PLATFORM_PATH=/usr/bin
```

The module cache must already contain the dependencies selected by the pinned
GoToTS and TS-Go `go.mod`/`go.sum` files. Toolchain assembly resolves that cache
offline. The npm selection must be the real package-owned `npm-cli.js`, not a
wrapper from a previously sealed toolchain. Go installation, Node installation,
and the supplied module cache are inputs; assembly snapshots and seals them
without changing the installed tools.

To compile the generated sources, install the stage-zero SDK from the TSTS
revision in `bootstrap-sdk.json` into the empty, ignored `tools/tsts`
directory. This is a generated TSTS package, not a checkout, a global npm
installation or this build's output. Keep this input available when cleaning
build products. The build checks its exact package bytes and the selected
Microsoft printer inputs; a different SDK with the same version is rejected.

```sh
git submodule update --init --recursive
mkdir -p tools/tsts
cp -R /path/to/stage-zero-tsts/{package.json,dist} tools/tsts/
npm ci
npm run build
```

Run `npm ci` after a lockfile change as well. The assembly tests use
esbuild and the ECMAScript scope linker before the product seals both tools.
The linker's parser and printer are build dependencies, not CLI dependencies.

Canonical Tsonic-flavored TypeScript is sealed in `.temp/generated`.
TypeScript-target output is written to `.temp/target`.

Generate and certify the compiler with:

```sh
npm run generate
```

The full compiler self-build requires 28 GiB available at startup of the
product phase. That phase runs with a 24 GiB process-group limit and no
swap. The other guarded phases use 12 GiB each, serially.

The resulting product is visible locally at:

- `.temp/target/`: final executable TypeScript and its exact target manifest;
- `.temp/target/out/`: emitted JavaScript runtime evidence;
- `.temp/run-*.time` and `.temp/run-*.finished`: guarded resource and status
  evidence.

Product-specific hot-path rewrites remain authoritative under
`implementations/` (or an explicitly selected translation/target profile),
then flow into transient output through regeneration. Generated files are
never the editing surface.

Before generation, the `source-usage` build phase checks the selected TS-Go
program with Go's parser and type checker. Callable locks cover replaced
bodies. When an optimization also relies on behavior outside those bodies,
check that assumption in `test/source-usage/` before enabling the optimization.
Use the resolved declarations, not names in source text. Include an upstream
mutation that violates the assumption and a control that still works.

For example, the checker indexes dense links directly. Its contract checks the
ID range, page growth, allocation, publication and missing-key behavior in
the original core stores. A different page lookup or a new side effect in
a bypassed read stops the build.

The symbol table keeps an index of the keys supplied at insertion. Native
lookup reads the name of the entry at each candidate position. The source
check follows that read through `KeyAt` and `Name`. It also checks that
`makeEntry` uses the symbol itself for a matching name and a fresh proxy
with its own name for an alias. Always reading slot zero, for example, would
make native lookup miss the second name while the cached index found it.

The five packed checker-key implementations depend on more than the bodies
they replace. The same phase checks the selected `keyBuilder` methods that
write IDs, counts, list elements and aliases, including word order, spill
behavior and the bytes passed to XXH3. For example, changing a word writer
to big endian stops generation even if its callers have not changed.
Generic reference encoding still calls the upstream helper directly.

The binder can construct a singleton declaration slice directly because the
arena is private and returns a fresh element with length and capacity one.
The same check follows the allocation through `NewSlice1` and `NewSlice`.
Removing the capacity bound would let an append overwrite the next
declaration. The build rejects that change, but permits tuning the chunk
limit without changing how declarations share storage.

The scanner inlines byte tests from helpers outside its locked methods.
The source check compares the resolved identifier and JSDoc predicates
over every byte, checks the end-of-input sentinel and cursor movement, and
rejects additional uses of the identifier table. For example, admitting
`+` in the table would turn `a+b` into one identifier in Go but not in TSTS.
Reordering equivalent character tests does not change the accepted set.

Updating a source digest alone does not approve the change. Reconcile the
affected implementation and its checks with the new source, then compare
against the pinned native compiler.

All package and callable implementations share the certified source-core
declaration projection at `implementations/certification/tsonic-core.d.ts`.
Run `node scripts/tsonic-core-certification.mjs --check` to verify that it is
byte-exact with the verified, built toolchain's provider model (after toolchain
construction); bundle-local declaration files
contain only implementation-private dependencies.

The target profile pins separate expected counts for the compiler and the
scalar fixture. Both use the same target settings. Counts check the emitted
result, never select optimizations or source files.

Run the smallest Go pointer -> canonical marker -> TSTS fact -> target AST ->
executable TypeScript proof with:

```sh
npm run check:scalar
```

This compiles the Go pointer increment, strict-checks the target, and requires
`Increment(10)` to return `11`. Its files stay under `.temp/scalar/`.

Run the complete generated/native compiler differential with:

```sh
npm run check
```

That command regenerates into `.temp/`, strict-typechecks the complete product,
and performs runtime parity against pinned native TS-Go. This includes
incremental state reuse in both directions and `--build` with project
references, a dependency edit, errors, cleaning and a reference cycle.
