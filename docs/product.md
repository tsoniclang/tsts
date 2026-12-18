# TSTS Product Contract

## Ownership

TSTS assembles one generated compiler. TS-Go defines the source behavior,
GoToTS defines generic translation, and this repository defines product
selection. No product decision is encoded in GoToTS.

Final executable TypeScript and emitted JavaScript are transient artifacts
under `.temp/`. They are never hand-edited or committed. The target manifest
binds the generated tree to the exact source, target profile, toolchain, file
membership, byte counts, and content digests for each guarded transaction.

The toolchain identity hashes every committed superproject entry and joins the
selected submodule gitlinks. No generated-output exception or recursively
self-authored committed snapshot participates in that identity.

## In-process checking

The package entry and CLI share the generated compiler, not a checker
protocol or a separate parser. Build both from one checked target tree.
Select exactly one of root files with options, a configuration file or
command-line arguments in an explicit filesystem. Library selection binds logical names
to actual files before root and reference tasks load. It never authorizes
fallback to another file. The filesystem choice for direct bundled reads
is independent. Canonical library order uses the logical name, not the
basename of the captured file.

Check with one compiler instance per request. Publish only references
issued by that check. Look up a known member on another type with its
original symbol: a unique-symbol key contains compiler bytes that cannot
round-trip through display text. Source-level property names use strings.
Use the checked symbol at the actual syntax location. A value-only lookup
on an arbitrary identifier can incorrectly turn a label or a type reference
into a value use. For a shorthand property the storage of the name is the
referenced value; the property itself retains its distinct declaration.
For a namespace member re-exported under another name, keep the export
specifier as its source and the resolved declaration as its selection.
Calls, ordinary reads and literal-key reads use the same symbol decision.
An ordinary variable storing a function does not become an export alias.

Report authored positions in UTF-16 units. Run
synchronous extension initialization before resolution and source analysis
after successful type checking. Required
dependencies grant fact reads; ordering constraints alone do not. One
extension owns a key and may compute a missing fact once per subject.
Close registration and writing when their callbacks return. Do not publish
partial facts after an extension error. Identify source markers by the
selected package, export and alias target, never by structural type.

Complete declaration providers register during initialization. The program
resolver asks for ownership at the actual containing path and resolution
mode. Unowned imports retain normal TypeScript resolution. Conflicts,
rejections, inconsistent identities and collisions with captured files
must not fall through to physical imports. Validate and snapshot the
selected declaration graph before rendering. Bound both the input graph
and its expansion; a small shared graph need not imply small output. Load
the declaration through the same filesystem and bind the emitted export
identities to actual checked declarations before notifying the registrar.
Neither a file under a similar name nor a value of identical type is a
provider receipt.

Projects select explicit roots, a configuration file or a command line
against the same captured filesystem. Use the generated command parser,
options and library reference graph. A required provider prefix is a
resolution constraint, not a request to retry a physical lookup. A failed
check or failed extension transaction cannot expose partial facts.
Report original compiler diagnostics at UTF-16 positions. Module and
declaration transpilation use the compiler's single-file emitters.

Binding and use facts retain the actual checked module and export symbol.
Exported markers describe uses by a consumer, not the provider's internal
references to its own declarations. Expose both the selected operation and
its operand occurrence, and distinguish a first-class marker value from
the operation that a direct invocation selects. Cache expression types by
exact node within a checked program: a second query on an object literal
must preserve the first type's identity, but equal literals must not coalesce.

Match each provider's member and signature rows to the actual declarations
in the emitted, checked order, including overloads, function types and
parameter passing modes. Only the selected signature authorizes the call.
Contextual object members, normal completion, generator yields, iteration,
symbol selection and disposal come from the checking program. Transform
only through the exact reader of a successful program; the output reader
and printer share the transformation's original-file association. An output
reader also admits its checked inputs, never the reverse. A
copied reader or a synthetic output node grants no checker access.

## Pinned Inputs

The gitlinks are authoritative:

- `vendor/typescript-go`: Microsoft TypeScript repository, with the selected Go module under `tsc/`;
- `tools/gotots`: selected GoToTS compiler and provider distribution;
- `tools/tsonic-typescript`: selected TypeScript target, project driver,
  source extension and target API;
- `tools/typescript-runtime`: selected ordinary TypeScript runtime.

A pin changes only with differential product evidence.

The Git selection owns source revisions. Go package discovery, builds and
tools use read-only module selection with VCS stamping disabled. Even a
`go list` of a local command must not add the checkout's pseudo-version to
the external module cache. Its files must match the selected closure exactly.

Callable source snapshots also bind the complete selected Go distribution.
Relocating identical bytes preserves that identity; choosing another
distribution with the same version string does not. The bootstrap archive
selected by the current callable contracts is recorded in `README.md`.
Changing it requires re-certifying the source snapshot while retaining and
checking each callable's declaration, signature, and body claims.
That inspection must use the sealed product toolchain, including its read-only
file modes, source snapshot, module cache, and closed environment. A digest
measured against the writable bootstrap installation is not the product's
source digest and must never replace a callable contract's selected digest.

GoToTS canonical output remains sealed. Product assembly copies those exact
manifest members into an isolated checking workspace before installing local
provider packages. TSTS checks that immutable byte set, the TypeScript target
returns transformed AST artifacts, and the product exact-joins target source
paths to canonical TypeScript paths before publication. Neither product
assembly nor the printer recognizes marker names or patches source text.

Checked provider declarations carrying neutral marker facts join the same
target lowering transaction. Their output paths must join existing declaration
members of the selected sealed provider package; they cannot add or rewrite
provider JavaScript. Assembly installs the exact provider package first, then
its selected lowered declaration artifacts in the unpublished transaction.
It never reinstalls canonical declarations over lowered ones. Source-membership
evidence and strict output checking include this declaration surface.

The canonical manifest's TypeScript members are the exact target source
artifact set. Every member and the product runner are explicit TSTS roots.
Canonical Go runtime members are rooted exactly once at their installed
`@gotots/runtime` source paths, without relying on incidental imports; their target artifacts are
rejoined to canonical `runtime/` paths. This supports library products whose
generated `program.ts` is empty without manufacturing imports, duplicating the
runtime package, or dropping unreferenced package modules.

Build tools are assembled from each pinned package's `npm pack` surface into
one isolated module graph. That graph contains exactly one `@tsoniclang/tsts`
package, a previously built generated SDK selected by `bootstrap-sdk.json`.
Its package manifest, runtime and declaration files are authenticated before
use and again in the assembled graph. The seed is an input, never the output
directory of this build. It contains the checker, target-AST contract,
wire encoder and bundled libraries. The output encoder's schema,
protocol and node flags must match the selected Microsoft source byte for
byte. The checker owns the input AST; the emitter owns only current wire
ordinals, field order and presence. The project driver, source-core,
target API, TypeScript target, and encoder therefore share one AST runtime. The
TypeScript target consumes finalized facts through the checked TSTS/target-API
contract, including shared-core finalized pointer/layout queries. The selected
Go ABI capability supplies data-layout registrations to the driver's one core
extension. Neither component defines alternative marker semantics. Every
declared internal edge is exact-owned in the sealed graph; an undeclared,
unneeded, or stale edge fails toolchain construction.
Nested dependency copies and whole-`dist` test leakage are not assembly paths.
Build-time dependencies use the same source package and registry as the
sealed graph. Use the selected Microsoft compiler for every TypeScript build.
Displaced links and build outputs stay in the guarded transaction.

## Selected Profile

Canonical preservation and executable product support are different contracts.
C# and Rust targets consume GoToTS's canonical output directly, not the lowered
JavaScript-profile TypeScript. Required pointer, pointee, aliasing, layout and
lifetime distinctions belong in ordinary types or shared target-neutral
markers. A target-specific representation must not erase those distinctions
from the canonical artifact.

Preserving a memory contract does not require a general JavaScript byte-memory
emulator. The JavaScript product must compile, execute and preserve its
established workload behavior and benchmark requirements. Add raw-memory
runtime behavior only for demonstrated product needs; do not make arbitrary
array/header codecs or native pinning prerequisites merely because canonical
facts describe them. Canonical fact admission and preservation proofs are
separate from executing those operations in JavaScript. Existing selected
profile boundaries remain explicit, never silent substitutions for Go meaning.

The compiler's source root is the `tsc` module under the selected gitlink.
The offline tool build and the package snapshot use the same Microsoft
revision. Only the module path in a cache or generated artifact uses Go's
uppercase escaping. A development Go toolchain retains its full executable
identity; the temporary tool module's language directive is the numeric Go
version declared by GoToTS, not a version guessed from the builder's name.

`gotots.json` selects `./cmd/tsc` for Linux/amd64 with cgo disabled and the
`noasm` build tag. Evaluation order uses the direct profile. Standard-library
and external providers are enabled. The product owns one execution extension
under `implementations.execution`, pinned to the same source program as the
callable implementations. Review that selection again when its source or
build changes. No assumption transfers to a standalone fixture or a different
program.

The compiler declares a bounded domain for native `int`, `uint` and `uintptr`
only: the selected execution depends on exact number operations on that
domain, including intermediate values and control decisions. A native-size
calculation requiring wider precision or full-width bit operations is outside
this assertion and requires an exact implementation. Fixed-width `int64` and
`uint64` retain BigInt (ABI `fixed64-bigint`): JSON parser state uses the high
bit of a `uint64` and must distinguish consecutive values. All narrower
results preserve Go overflow. Source identity is not a numerical proof;
retain executable differentials on real projects and boundary inputs.

This is one synchronous product. The same execution extension selects inline
goroutine execution. GoToTS emits ordinary synchronous callable contracts. The
TypeScript target may change pointer, scalar, and representation shapes, but
it does not infer callable effects or remove `Promise`, `async`, or `await`
after generation. The product runner selects TS-Go's own `--singleThreaded`
compiler path exactly once before entering its generated `main`; native
differentials select the same path. TS-Go's `singleThreadedWorkGroup` therefore
queues source work and drains it in `RunAndWait` without requiring JavaScript
tasks, promises, or a second scheduler model. A reached Go goroutine outside
that source-owned serial path still follows GoToTS's fixed contract: it runs
inline, and a channel or synchronization operation that would suspend fails
loudly at its typed owner. Channel suspension is a host error, not a
recoverable Go panic. This is a bounded serial product semantics, not a
claim of Go concurrency parity, and no alternate execution profile exists.

`typescript-target.json` also selects one executable packaging route:
`single-esm`. After strict TypeScript checking and JavaScript emission, TSTS
verifies implementation contracts against the unbundled graph, then invokes
the exact esbuild binary sealed in the immutable toolchain. The bundler
links the reachable graph with only `node:` built-ins external. Before full
minification, the sealed ECMAScript linker puts execution in one awaited
function scope so hot compiler references use local bindings instead of
module cells. The static imports remain live at module scope. The executable
ABI permits named output variables, not arbitrary library exports. The linker
keeps their module bindings and evaluates their initializers at the original
positions alongside the other statements. This includes the scalar runner.

In that scope the linker emits independent object-literal arrow properties
as concise methods. V8 can defer parsing method bodies on the cold CLI path,
including the generated reflection operations. Both forms create a fresh,
non-constructible function per object with the same name, arity and property
attributes. Keep expression results as explicit returns. Exclude computed
keys, the prototype setter and any subtree mentioning `this`, `super`,
`arguments`, meta-properties or `eval`, including parameters and nested
functions. Other arrows stay arrows. The executable does not expose source
spelling of its internal functions as a reflection contract.

The closed compiler also initializes ordinary record fields once. For
example, in a class with `key; constructor(key) { this.key = key; }` the
assignment itself creates the own data property. Only omit the redundant
declarations when the constructor starts with one assignment per field in
declaration order, from plain parameters, literals, `void` of a literal, or
`this`. No user code may observe an intermediate state. Initializers,
computed members, duplicate keys, a base constructor, and observable
prefixes are not eligible. Keep static initialization in place.

This is an executable-only assumption about the pinned compiler and its
ordinary Node intrinsics, not a JavaScript library transform. Internal
constructors are not published and prototypes are not modified. Check
direct construction and static references, and exclude indirect prototype
operations. An assignment can invoke a setter instead of defining an own
property: exclude conflicting accessors on the class and on **any** derived
class in the graph, even when a base is reached indirectly. Preserve
property order, descriptors and the identity of each new object.

The compiler executable shares one frozen nil slice descriptor. The sealed
linker owns this decision when assembling the emitted `@gotots/runtime/slice.js`
module, after strict checking. It authenticates the exported class, constructor
and zero-argument factory against the null backing and three zero words.
A different producer stops assembly. No other module, field value, view or
slice constructor participates. Canonical types, including invariant pointers
to slice elements, retain their exact element types.

This is sharing a value, never a variable location. For `var a, b []int`,
`&a` and `&b` remain distinct. Neither has an element address, reads still
panic and appending to either one obtains its own storage. A zero-length
allocation is not nil. The compiler cannot observe JavaScript identity of
descriptor objects or attach state to them; this is not a general GoToTS
or JavaScript library assumption.

The linker operates on an ES2022 syntax tree, keeps optional-chain boundaries,
and rejects a printed tree that does not parse back to the same structure.
The scope does not introduce scheduling within the compiler. Module completion
waits for actual top-level awaits, including Node worker startup. Toolchain
construction seals the linker with its parser and printer; none ship in the CLI.
The transient TypeScript remains the readable inspection artifact; the
transient executable is `out/tsts.mjs` plus one canonical v2 manifest containing
the exact input graph, external set, bundler and linker identities, and output digest. The
superseded multi-file JavaScript graph is removed only by the successful atomic
packaging transaction. No text rewrite or second executable route survives.

The same profile derives its representation-transport callable set from the
exact pinned GoToTS gostdlib manifest. Only signature-certified synchronous
generic kernels with generated-caller representation facets enter that set.
TSTS passes the immutable, canonically ordered module/export identities to the
TypeScript target; it does not maintain a product-specific callable list. The
target exact-joins each selected call and admits only generic-owned parameter
shapes. Its sealed evidence must match the profile digest and callable count
and must report the exact number of selected calls for the input. A stale manifest,
duplicate identity, concrete parameter, or same-spelled ordinary call remains
an external boundary rather than becoming an optimization exception.

The target assembly selects one input (`compiler` or `scalar`), which fixes
the canonical source directory, runner, output directory and acceptance row
together. Both use the same pointer, scalar and representation policies
and certified transport manifest. Schema 14 of `typescript-target.json`
requires both rows. These counts verify
the target's independent decisions; they never select an optimization.

The compiler additionally certifies addresses of embedded records:
`NodeDefault.Node` in the AST factory module, `SymbolWithData.s` and
`SymbolWithData.d` in the AST symbol module and `TypeBase.Type` in the
checker types module. A symbol may change which data it refers to; the
address of the data embedded in its original owner does not change.
In the checker, the five `$prefix` producers in the object, interface,
union-or-intersection, union and intersection storage declarations address
the existing embedded record. The address belongs to the exact field of
that record, not to a reconstructed type or a structural peer. Each mapper
constructor takes the address of the embedded `TypeMapperBase.TypeMapper`
after initialization. Inference owns two distinct mapper slots; the fixing
and non-fixing mappers cannot share an address.
The canonical zero and copy constructors
initialize a distinct header before its address escapes. Assignment
updates the fields of that header **in place**. No write through a
structural or pointer alias may replace the header itself. The target
may therefore retain the referent in an ordinary location while preserving
the owner and key for equality, hashing and enclosing-record lookups.
Reflection takes addresses through its own, replaceable storage. Those
producers are not certified. Scalar assembly supplies no such claims.

Each field claim names the exact declaring document, owner, field, document
taking the address and checked address count. The owner is the declaring
class or the top-level constant whose explicit type declares the storage
field. Equal record shapes do not share an approved identity.

The compiler selects stable static calls on the AST, parser and checker
classes named by the profile. Go methods have a fixed implementation.
The generated classes receive the Go receiver as an explicit argument;
the compiler and its replacements never install, delete or intercept
methods or replace the class binding. The single-ESM CLI does not publish
the internal modules or expose those class bindings to consumers.
Each count covers the whole checked input, including implementations,
generic support and adapters. Count only the invocations that survive
the pointer and representation plans. Passing a converter method as a
value or retaining a projected callee read is not a call. The target binds each
eligible method once after its class and forwards live bindings through
existing named imports and re-exports. Reject changed counts, invalid
owners, observable namespaces or a lost module edge before publication.
Go interface dispatch, external calls, method values and receiver
evaluation are unchanged.

Both kinds of certification use one input digest. Before lowering, the
compiler input must match the reviewed digest of the canonical files
in manifest order (including the manifest itself), followed by the
assembly runner. Use the package file digest over actual staged bytes.
The target checks declaration identity, writes, storage eligibility and
counts; these do not prove freedom from hidden alias writes. A changed
input requires renewed review of initialization, assignment, alias
behavior and method stability, not automatic renewal of the digest. Neither contract changes
GoToTS translation or the canonical source.

| Input | Pointer-key maps | Dominated nil checks eliminated | Primitive references | Consumed marker imports | Transport calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| Compiler | 74 | 10,676 | 13,631 | 93 | 347 |
| Scalar increment | 0 | 0 | 15 | 2 | 0 |

The increment has no map or generic provider call, and its only nil check
must remain. Zero is a required result, not permission to omit evidence.
A source, compiler, or target-pin change that alters any count requires
review and recertification. TSTS compares each count after path-validated
private staging, before manifest sealing and publication. A mismatch preserves
the unpublished candidate and leaves the previous output untouched.

Of the compiler's pointer-key maps, 73 belong to generated map support and one to
the checker. The first check of a receiver stays in place. Only dominated
checks are eliminated. These counts describe
this pinned input, not a general optimization ratio or a runtime guarantee.
For example, in the scanner the checked scanner pointer is the receiver
of a string field access in `s.text.slice(s.pos)`. The receiver must be
evaluated before the bound. The first pointer check remains; the second
use can reuse the checked binding. Neither a check of the string bounds
nor an independent pointer check may be removed on that basis. Checking
a stable pointer once does not authorize sharing its contents. Every load
through a retained mutable location still executes. For example, a field
address that survives replacement of its containing record must read the
new contents, not an earlier snapshot. A binding with its own address
taken cannot share a check: an alias may reassign it.

Each product build also translates GoToTS's package-state record fixture from
the toolchain's exact pinned Git object. The real shared checker and TypeScript
target lower its canonical `struct`/`field` declarations; strict checking and
execution compare both calls with native Go. A missing-initialization control
must disagree. GoToTS retains the canonical golden and typecheck, but never
executes resolution-only marker bodies to simulate a target.

Both pointer profiles must also reproduce the native array-storage case
where a pointer to a generic page survives replacement of its enclosing
record. The page holds a slice and a pointer, not a payload by value.
Bound and unbound methods share slice elements without aliasing their
receiver copies. The companion record with a payload by value still needs
the actual storage projection. Neither layout depends on which concrete
type argument was first encountered.

Target-neutral primitive facts are required lowering rather than an optional
optimization. The checked source selects each primitive by exact declaration
identity and records its runtime base; the TypeScript target rewrites that
exact type reference to `boolean`, `number`, `bigint`, `string`, or `object`
and removes its fully consumed type-only marker binding. Local same-spelled
types remain untouched. The sealed target evidence carries exact reference and
binding denominators, and strict assembly rejects any surviving selected
marker-module dependency.

Module aggregation is a bounded internal equivalence envelope. It may remove
loader and per-module initialization overhead, but it must preserve ESM
dependency initialization order and may not change the compiler's exit status,
stdout, stderr, or emitted files. Deterministic bundle bytes, side-effect
ordering, exact input membership, external membership, output mutation, and
failed-transaction retention are permanent gates.

## Product Implementations

Directory watches belong to the selected Node implementation of
`github.com/microsoft/TypeScript/tsc/internal/fswatch`. The batch operation
records one result per request in order and returns a nil slice for an empty
batch. A failed registration releases earlier handles and pending timers before
returning its original error, with no visible prefix of live watches. Each
request retains its own callback, options and directory. Closing is idempotent.
The Node backend coalesces host notifications, not kernel-specific records.

`gotots.json` selects one project-wide implementation-certification source at
`implementations/certification/tsonic-core.d.ts`. It is a deterministic,
checked-in projection of the complete virtual declaration model supplied by
the exact pinned `@tsonic/source-core` and `@gotots/abi`; it is not an independent declaration
authority. `scripts/tsonic-core-certification.mjs` fails closed on an unknown
module, declaration, member, type, or binding shape and byte-compares the
projection in every exact-toolchain product transaction, never against ignored
submodule build outputs. The denominator gate pins all 79
provider declarations and their exact names. Independently, GoToTS seals this
source into every package and callable implementation verifier, and the guarded
full-product TS-Go transaction strict-typechecks every selected implementation
and generated consumer. Bundle-local certification files may declare only
private runtime dependencies; no second `@tsonic/core` declaration owner is
permitted.

`implementations/xxh3` atomically replaces
`github.com/zeebo/xxh3@v1.1.0` for this profile. Short keys use precomputed
secret masks and unsigned 32-bit byte permutations. For 9–240 byte inputs,
the 128-bit digest multiplies pairs of 32-bit words using exact 16-bit
partial products and explicit carries. No full 64-bit operand passes
through a JavaScript number. Digest halves remain bigint. `Uint128` uses the
two-word record itself as storage, with an independent value on copy and
the explicit receiver `Uint128.Bytes(digest)`. Its unseeded 64- and 128-bit
results must match that Go implementation byte for byte. Incremental file
versions and mapper identities serialize the digest; trace identifiers
depend on Sum64, which is not in general the low word of Sum128. Hash128
and HashString128 consume the same octets as successive Write and
WriteString calls, including split and ill-formed UTF-8. The state retains
bounded storage, supports independent copy and reset, and finalization does
not consume it. The product gate compares offset slices, raw byte strings
and incremental hashes against the pinned Go package for every length from
0 through 256, checks longer stripe transitions and verifies canonical
big-endian projection.

The Linux amd64 Unix implementation uses the selected descriptor flags and
path bytes. Readlink copies one link's bytes, up to the caller's buffer
length, with no terminator. This includes the compiler's O_PATH open and
/proc/self/fd lookup; resolving the input path again would not identify the
opened file. Preserve system errors as syscall.Errno. The batch profile
does not expose a terminal ioctl; the two terminal queries return ENOTTY.

The generated package implementation and every generated package body are
absent when the bundle is selected. Consumers retain ordinary generated
imports and source-facing signatures.

Product-specific scheduling and hot-path substitutions are complete callable
body replacements under `implementations/`. Each one exact-joins the
load-owned selected-source snapshot, canonical Go callable identity, generated
TypeScript signature, and canonical source-body digest before the translated
body is omitted. Package implementations remain package-atomic. A generic
translation or representation optimization remains owned by the selected
GoToTS or TypeScript-target profile. Neither class may patch generated text:
its result becomes visible only by regenerating the complete transient product
and passing the differential gates.

### Enclosing storage

The compiler's execution declaration selects a source-pinned enclosing
index factory from `implementations/enclosing-index.ts`. Generated support
initializes it once for the whole output, not once per source file. All
projecting modules import that same binding. The factory receives
no compiler objects, names or global registry. Each zero-offset view gets
one typed index; its key is the actual innermost storage object, and its
value is the original enclosing location. Registration replaces only the
location for the same view and key. An absent or crossed view remains
absent, so the generated checked lookup still fails.

Only this closed product owns these extensible records. One private symbol
holds a chain of view bindings across modules. Each view owns a fresh
identity; another program receives a different slot. An insertion reads
the previous head once. No index retains a key. Ordinary assignment
changes the declared fields in an existing record; copying constructs fresh
storage from those fields and never transports bindings. For example, a
`TypeReference` and its embedded `ObjectType` must both resolve on the same
`Type` key, even after a repeated registration through a new location.
The compiler's generated records and hand implementations must not clone
keys by symbol-inclusive spread, freeze them, inspect private symbols, or
pass them to an unreviewed external observer. Review those operations and
the complete selected key families on source changes. A frozen key or stale
implementation is an error, not grounds for using another index.

### Callable implementations

The callable root is `implementations/callables`. Each directly exported
function carries one fully qualified `@go import/path#declaration` JSDoc tag.
Methods identify the declared value or pointer receiver. Selected bindings
refer to the authored function itself, not a forwarder. The compiler checks
the Go body but does not translate it. A generic replacement names only
its required operations after `kernel`. Adjacent envelope files describe bounded intentional
differences, not selection. The one generated `implementations.lock.json`
is reviewed with changes to these modules or their selected Go snapshot.
The pinned toolchain's `gotots implementations check` never modifies it.
Use `gotots implementations update` with the same source and tool selection
as generation, then review and run the complete product gates.

The replacement's own TypeScript references select dependencies. For
example, the scheduler reaches the status reporter through its private
listing helper. The two report methods have different generated owners,
so one cannot retain the other just by sharing a name. Removing an
original Go call removes its demand unless another live path needs it.

The project build scheduler selects `Orchestrator.buildOrCleanOrder`. The
native CLI starts a goroutine that waits on each task's completion before
reporting in project order. An immediate serial call would block before
starting the first builder. The synchronous CLI calls the generated
`rangeTasks` and `buildOrCleanProject` in dependency schedule order, then
receives completed tasks and calls the generated report methods in the
requested order. It retains each pending task result until its turn. Private
overlap of reporting and building is not observable in the supported CLI;
task channels, cancellation, circularity, diagnostics and final status are
not replaced by a second project builder. The ordinary Go channel contract
still rejects operations that would block.

The callable replacements for `Scanner.Scan` and `Scanner.scanIdentifier`
own token dispatch and identifier recognition respectively. Operate on
the scanner's actual byte window and state. Keep the full start before
trivia, the token start after trivia, the byte end, flags, token value,
comment directives and the position and flags visible to error callbacks.
Dispatch a leading zero by its radix prefix; decimal zeros go to the
same decimal reader as other digits. A greater-than token is single until
rescanned. Preserve JSX, JSDoc, conflict markers and trivia mode.
An ASCII identifier may finish directly only at a complete boundary.
On a non-ASCII continuation or escape, restart at its first byte after
the private prefix and use the selected Unicode and escape rules. Never
interpret the byte offset as a Unicode code-point or UTF-16 source offset.

The scanner classifies a keyword through the initialized Go table and
hash, not a second keyword list. Read the slot by value and compare the
entire byte spelling; even a perfect hash of the keywords admits other
spellings in those slots. For JSDoc the scanner searches the comment's
one-code-unit-per-byte view for each `@`, accepting a tag only before
space, tab, CR, LF, `}`, `*` or the end of that comment. Preserve the
existing flags. The AST import prefilter uses the same byte convention:
one forward search from the given offset, including matches in comments
and within identifiers. The original AST walk determines which matches
are calls. Neither operation decodes or normalizes the source.

The binder's private single-declaration arena serves only
`newSingleDeclaration`. Allocate the one-element slice directly with
capacity one. Preserve the actual pointer (including nil), the native
nil-receiver panic, aliasing within a slice and independence across
calls. Appending detaches from the one-cell backing. Other slice arena
clients, including the parser, retain their own allocation semantics.

`Arena.New` returns
one fresh zero-valued pointer cell directly: its Go backing slice is private,
its capacity and allocation order are unobservable, and retaining the same
value through both the returned pointer and an arena slice would duplicate the
JavaScript reachability graph. Its named internal-algorithm envelope still
preserves the native nil-receiver panic exactly. `LinkStore.Get` likewise lets
its entries map own each fresh value rather than retaining it through a second
arena. Arena requests only `zero:T`; LinkStore also requests the map constructor
selected by the exact receiver field `s.entries`.
Neither allocates chunks or requests the element-size operation used by
`nextArenaSize` in the original allocation path.

The checker's `links.go` callable set owns node and symbol lookup. Get,
TryGet and Has load the original atomic ID. A zero ID goes to the store's
actual block generator, even on a miss. Only Get receives a zero operation
or creates a link. An allocated pointer to a nil value is a present link.

Only IDs in the 2²⁴-wide interval starting at `BlockIdOffset` become number
indices. The relative index selects a 256-entry page and a slot. The original
slice and page pointers preserve backing and spare-capacity sharing until
reallocation. Other IDs remain complete uint64 keys in the original sparse
map, using the core link allocator. There is no secondary index. Compare the
boundary and mutation trace and nil failures with Go. Exercise both ID
generators, neighboring wide IDs, independent descriptors, copied maps,
holes and spare capacity directly.

The selected AST symbol table has one ordered slice of entries and one
native position index. The index is local to the table, allocated on the
first insertion, and maps the exact byte string to its zero-based ordinal.
GoString.text returns one code unit per byte, including internal 0xFE names.
Unicode decoding, normalized keys, symbol spelling as an alias key and
reusing the Go probe table are incorrect. An empty map and a nil receiver
have no hits. No indexed entry changes name in the selected compiler:
the binder and checker initialize names before publication. Go's private
index slice has no observer in this profile and remains nil.

Insert and replace use the pinned makeEntry for name proxies. Insert appends
one entry directly to the ordered slice, without a staging array. Replacement
retains the ordinal. Delete closes the gap in index insertion order. Updating
an existing key keeps its place, so each shifted slot reads its original
successor before that successor can be overwritten.
Clone owns an independent index and entry sequence but shares the symbols.
Clear releases every reference. The generated KeyAt, SymbolAt, iterators,
Get and Lookup still own key and symbol reads; lazy member instantiation
remains the checker's responsibility. The checker constructs all enclosing
locations when it creates the type. Reading lazy state uses the embedded
Type storage as the key to the registered TypeReference location. Preserve
the object flag test and AsTypeReference kind bounds before lookup. No
temporary address, intermediate registration or cached mutable result is needed.
Verify the full mutation sequence,
nil and alias semantics, byte collisions and both sides of the upstream
linear cutoff against the pinned native package before sealing the CLI.

StructuredType.getMember observes eager members first. For a lazy
receiver the checker selects its existing layout and searches its member
table. An already populated ordinal belongs to that receiver, not the
shared layout. Return that symbol directly; only the pinned getPropertyAt
may materialize an unresolved slot, including inherited properties.
Never share one instantiation's symbols with another.

The checker's list, instantiation, conditional, indexed-access and relation
keys use the same byte streams and XXH3-128 function as native TS-Go. Emit
the bytes of flat keys directly: little-endian 32-bit type IDs and flags,
64-bit lengths and symbol IDs, explicit alias presence and the exact trailing
markers. Resolve the actual symbol ID when the alias is visited. A type
list alone has no alias byte. Identity relations order the two operands
before testing for generic arguments. Keep the native left-to-right
constraint discovery and the checker's recursive generic writer; an
unconstrained generic pair has a different encoding from two ordinary IDs.
Compare both hash halves and the constraint bit against the selected Go
checker, including lists across its inline-buffer limit. There is no
second cache, alternative hash or assumption that symbol IDs fit in 32 bits.

The only physical filesystem in the pinned program installs `os.DirFS`
as its root provider. Its `ReadFile` rejects network paths before taking
the read semaphore, calls the original root splitter, and releases the
semaphore on every exit. At this boundary the caller observes only text
and success, never a mutable byte slice or a specific I/O error. Read
through the provider's directory resolver directly into a byte string.
An unreadable path fails; an empty file succeeds. This selection does not
apply to the common filesystem method or to virtual roots.

The pinned VFS gives `decodeBytes` the immutable bytes of one successful
file read. Only this private boundary may discard the original storage
identity. Materialize the file once as a native byte string: each JavaScript
code unit represents one Go byte. Do not decode ordinary input as Unicode.
Remove one UTF-8 BOM; for a UTF-16 BOM, read complete units in the indicated
order and use the shared scalar encoder, including replacement of unmatched
surrogates. Preserve a second BOM as content. Scanner byte positions,
diagnostic columns and source maps remain the upstream compiler's decisions.
General unsafe strings retain their region and address semantics.

Checker comparison and sorting are translated from source. Same-parent
comparison consults positions without opening source files. The final
symbol tie-break reads actual IDs, which may be allocated on first use.
No separate checker implementation or symbol ordering policy is selected.

## Source usage checks

An optimization that depends on how the selected compiler uses a facility
needs a build-time check of that assumption before it is enabled. Put the
rule and a compiling counterexample in TSTS, not in GoToTS. Check the
resolved producer and consumers, not a token spelling, file count or timing
sample. Reject an unrecognized use rather than switching implementations
at runtime. Updating a source digest does not authorize a changed use.

The first product phase runs `source-usage` from the profile's actual
compiler entry in the sealed TS-Go module, with the selected build tags,
platform and cgo setting. The pinned Go package loader and type checker
resolve the dependency graph and the declarations used by each operation.
The current checks cover:

- Physical reads: the private filesystem is constructed once with the
  actual standard-library directory factory. Its owner and embedded
  receiver stay confined. The common splitter returns the directory
  corresponding to the reported root. Check the entire skipped read:
  split the actual argument, read the returned filesystem and relative
  path with `io/fs.ReadFile`, preserve the two failures and empty success,
  and pass the complete unmodified nonempty bytes to the selected decoder.
  Reject any additional work, including deferred observers.
- Symbol tables: restrict the ordered storage and private index to their
  actual consumers. A shallow copy can share entries without the position
  index. A rename after insertion can change the result of Go's linear
  search without changing the indexed key. Reject storage used by value,
  including implicit local copies. Require the existing table readers to
  read length, select an entry or range over the captured slice without
  exposing it. Only the setter and the fresh proxy constructor may store
  a name. Reject unexpected accesses, indirect writers and setters
  outside fresh initialization. A fresh local may have its flags set
  before its name or shared data, but may not be published first.
- Allocation: the binder's singleton arena belongs to its declaration
  constructor. Only the arena allocators can consult private chunk data,
  and only each link store's allocator can access that store's private
  arena. A shallow copy of a used arena can give two independent cursors
  into the same backing chunk. Reject copies of arenas or symbol storage
  through a containing record or array, including promoted methods that
  hide the embedded field. Reject value receivers even when invoked on
  pointers. Distinguish pointer aliases and assignment
  destinations from copies. The printer embeds a dereferenced fresh AST
  factory; check that the selected constructor returns the address of a
  fresh literal and not a previously used factory.
- Indirect copies: check the element type of built-in copy, append and
  value iteration, including iteration through a pointer to an array.
  A slice of pointers is not a slice of the records they designate.
  Inspect inferred as well as explicit generic arguments. For a protected
  record, require a pointer-only leaf helper: its checked body cannot use
  the parameter as a value, forward it to another generic or call arbitrary
  code. The selected arena itself holds the actual Symbol and SymbolWithData
  records under the allocator checks above. Other generic containers of
  protected values require review before they can enter the build.
- Checker links: page geometry, block IDs and the dense range must match
  the constants assumed by the implementation. An already assigned ID
  bypasses its generator. Require both generator bodies to read the key's
  own atomic ID, guard the allocation with a zero test and return that
  same 64-bit value. Extra work on a hit invalidates the shortcut. ID
  allocation on a miss still runs upstream. The replacement also
  bypasses three core store methods. Require sparse TryGet to read the
  given key directly. Check both dense operations against the same page
  shift and slot mask. TryGet must return nil on absence. Get must
  grow the original slice with the selected slices.Grow operation, then
  allocate and publish only missing pages and missing links in order.
- Lazy member lookup: the checker can return an existing non-nil property
  only while the original method reads that same slot and returns it
  unchanged. Check the exact receiver, lazy-state call, index, nil guards
  and returned local. Property construction on a miss still runs upstream.
  The lazy-state reader bypasses two projections. Require StructuredType
  to select Type.objectFlags and TypeBase.AsType through its initial
  ConstrainedType.TypeBase path. A second embedded TypeBase could select
  the same method on different storage. AsType must return the address
  of its embedded Type, not a copy. Verify that
  Type.AsTypeReference selects the inclusive reference-through-tuple
  range, converts that same receiver via unsafe.Pointer and returns nil
  outside the range. The selected Go compiler source enforces the
  zero offsets of these embedded headers at compile time.

These are source-use checks, not proofs of arbitrary aliasing or algorithm
equivalence. Keep the independent source and body locks, target checks
and native differential tests. Mutation tests use in-memory file overlays;
they do not change the selected source or the compiler executable.

## Exit Evidence

A release candidate must generate and strict-typecheck the complete compiler,
emit JavaScript, and compare the generated executable with pinned native TS-Go
on valid input, syntax diagnostics, and semantic diagnostics. Exit status,
stdout, and stderr are compared exactly for the certified fixtures; the valid
fixture's emitted file set and bytes are also exact-joined. The inputs include
labeled tuple spreads into a fixed-arity call, both with matching elements
and with a wrong element type, to exercise the checker's synthetic arguments.
Project mode must load a real configuration, find its inputs, resolve an
import and produce the exact JavaScript, declaration and source map files.
Incremental project checks require identical cold file lists and bytes,
including the build state. Both compilers must reuse their own state and the
other compiler's state without emitting files, diagnostics or changing bytes.
Generation, typecheck, startup, minimal-compilation time, peak RSS, source
size, and output size are reported at the exact pins.

The same checkpoint seals the freshly generated final TypeScript under
`.temp/target`. Its manifest carries the canonical semantic, target-profile,
and historical toolchain digests plus exact member paths, byte counts, content
digests, and the fixed entrypoint. Source drift, missing files, extra files,
stale toolchain selection, and post-seal edits all fail the checkpoint.

The product check owns four serial, resource-disjoint guarded transactions:
assembly tests, exact toolchain construction, product generation plus strict
typecheck, and runtime replay. Toolchain construction commits its immutable
historical root before the generation transaction opens it. Each transaction
receives a fresh cgroup so process and file-cache charges from an earlier phase
cannot consume the next phase's memory envelope. Wrapping the whole check in
one outer guard is forbidden. The replay transaction preserves a previous
run's emitted JavaScript by moving it to a timestamped `.temp/preserved/`
directory before re-emitting. Failed runtime artifacts therefore remain
inspectable without contaminating or blocking the next exact assembly.

The full product transaction holds the generated compiler's checked program,
provider facts and lowering plan together. Its guard defaults to 24 GiB,
including a 20 GiB Node old-space limit, with at least 28 GiB available at
launch and a 60-minute deadline. Assembly, toolchain construction, scalar
checks and replay retain 12 GiB, 10 GiB old space, a 16 GiB availability
floor and a 30-minute deadline. Every transaction disables swapping.

The bounded scalar check uses the same constructor/opener split: its first
guard may construct and select the immutable toolchain, while its second guard
may only open that selection and execute the scalar product.

The synchronous product additionally exact-joins its generated callable
surface against the selected source profile. Generated Go callable
declarations and calls contain no unexpected `async`, `await`, or
Promise-bearing ABI. GoToTS owns the callable contract; the TypeScript target
independently rejects authored suspension nodes from the exact checked tree
before planning or printing. Its sealed evidence exact-joins
`sourceExecution: "synchronous"`, the selected optimization identity, and the
complete source membership. Representation evidence separately exact-joins
the certified generic-kernel transport digest, denominator, and selected-call
count. Neither gate decides semantics by marker spelling or repairs generated
source. Adding an obsolete concurrency selector, changing
the target execution contract away from `synchronous`, removing the product
runner's source-owned serial selection, or supplying that selection more than
once must fail before publication.

`npm run replay` resumes from the current certified generated source and runs
only JavaScript emission from `.temp/target`, provider/runtime assembly,
implementation verification, deterministic executable bundling, native TS-Go
construction, and the exact runtime differential. It uses the
same guarded execution and output preservation policy as the full check.

`npm run generate` and `npm run check` execute the same complete guarded
checkpoint. Both leave the certified TypeScript, manifest, JavaScript, and
bounded resource evidence under `.temp/`; neither publishes or commits a
generated tree.
