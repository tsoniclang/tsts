import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { removeSuccessfulScratchTree } from "../scripts/scratch-lifecycle.mjs";

const root = resolve(process.argv[2]);
const output = join(root, ".temp/target/out");
const moduleAt = path => import(pathToFileURL(join(output, path)).href);
const internal = "github.com/microsoft/!type!script/tsc/internal";
await moduleAt("program.js");
const { GoString } = await moduleAt("node_modules/@gotots/runtime/string-value.js");
const { GoPanic, GoRuntimePanicValue } = await moduleAt("node_modules/@gotots/runtime/panic.js");
const { location } = await moduleAt("node_modules/@tsonic/typescript-runtime/dist/location.js");
const scanner = await moduleAt("modules/" + internal + "/scanner/scanner.js");
const { Scanner, lookupKeyword } = scanner;
const { Message } = await moduleAt("modules/" + internal + "/diagnostics/diagnostics.js");
const { TextRange } = await moduleAt("modules/" + internal + "/core/text.js");
const { LanguageVariantJSX } = await moduleAt("packages/" + internal + "/core/package.js");
const { Binder } = await moduleAt("modules/" + internal + "/binder/binder.js");
const { Node } = await moduleAt("modules/" + internal + "/ast/ast.js");
const { findImportOrRequire } = await moduleAt("modules/" + internal + "/ast/utilities.js");
const lexer = await moduleAt("implementations/tsts/scanner-text.js");
const tokens = await moduleAt("implementations/tsts/scanner.js");
const imports = await moduleAt("implementations/tsts/import-text.js");
const binder = await moduleAt("implementations/tsts/binder-declaration.js");
assert.equal(typeof lookupKeyword, "function");
assert.equal(lookupKeyword, lexer.lookupKeyword);
assert.equal(Scanner.Scan, tokens.scan);
assert.equal(Scanner.scanIdentifier, tokens.scanIdentifier);
assert.equal(Scanner.scanJSDocCommentForTags, lexer.scanJSDocCommentForTags);
assert.equal(Object.hasOwn(scanner, "hasJSDocTag"), false);
assert.equal(findImportOrRequire, imports.findImportOrRequire);
assert.equal(Binder.newSingleDeclaration, binder.newSingleDeclaration);

const source = join(root, "vendor/typescript-go/tsc");
const scratch = await mkdtemp(join(root, ".temp/source-fastpaths-"));
const replace = {
  [join(source, "cmd/tsts-source/main.go")]: join(root, "test/fixtures/source-fastpaths.go"),
};
for (const [name, content] of Object.entries({
  scanner: `import "github.com/microsoft/TypeScript/tsc/internal/ast"
var TSTSKeywords = textToKeyword
var TSTSLookup = lookupKeyword
var TSTSTags = (*Scanner).scanJSDocCommentForTags
var TSTSIdentifier = (*Scanner).scanIdentifier
var TSTSVariants = []identifierVariant{identifierVariantStandard, identifierVariantJSX, identifierVariantRegExpGroupName}
func TSTSFlags(text string, before ast.TokenFlags) ast.TokenFlags {
    var receiver Scanner
    receiver.tokenFlags = before
    receiver.scanJSDocCommentForTags(text)
    return receiver.tokenFlags
}`,
  ast: "var TSTSImport = findImportOrRequire",
  binder: "var TSTSDeclaration = (*Binder).newSingleDeclaration",
})) {
  const bridge = join(scratch, name + ".go");
  await writeFile(bridge, "package " + name + "\n" + content + "\n");
  replace[join(source, "internal", name, "tsts_source.go")] = bridge;
}
const overlay = join(scratch, "overlay.json");
await writeFile(overlay, JSON.stringify({ Replace: replace }));
const native = spawnSync("go", ["run", "-overlay=" + overlay, "./cmd/tsts-source"], {
  cwd: source, encoding: "utf8",
});
assert.equal(native.status, 0, native.stderr);
const expected = JSON.parse(native.stdout);

function bytes(encoded) {
  const text = Buffer.from(encoded, "base64").toString("latin1");
  return GoString.fromText("!" + text + "import @see").slice(1, text.length + 1);
}

function checkNil(run, message) {
  assert.ok(message.length > 0);
  assert.throws(run, failure =>
    failure instanceof GoPanic && failure.value instanceof GoRuntimePanicValue &&
    failure.value.Error().text() === message,
  );
}

for (const { Text, Kind } of expected.Words) {
  assert.equal(lookupKeyword(bytes(Text)), Kind, "keyword bytes " + Text);
}
assert.equal(lookupKeyword(GoString.empty), 0);
const receiver = Scanner.$zero();
const reader = receiver;
receiver.ScannerState.pos = 71;
Scanner.Reset(receiver);
assert.equal(Scanner.TokenEnd(reader), 0);
for (const { Text, Before, After } of expected.Tags) {
  const state = Scanner.Mark(reader);
  state.tokenFlags = Before;
  Scanner.Rewind(receiver, state);
  Scanner.scanJSDocCommentForTags(receiver, bytes(Text));
  assert.equal(Scanner.TokenFlags(reader), After, "JSDoc bytes " + Text);
  assert.equal(state.tokenFlags, Before);
}
Scanner.scanJSDocCommentForTags(undefined, GoString.fromText("no tag"));
checkNil(() => Scanner.scanJSDocCommentForTags(undefined, GoString.fromText("@")), expected.ScannerNil);
checkNil(() => Scanner.Scan(undefined), expected.ScanNil);
for (const sample of expected.Identifiers) {
  Scanner.Reset(reader);
  Scanner.SetText(reader, bytes(sample.Text));
  const valid = Scanner.scanIdentifier(reader, 0, sample.Variant);
  assert.deepEqual({
    Valid: valid, End: Scanner.TokenEnd(reader), Flags: Scanner.TokenFlags(reader),
    Value: Buffer.from(Scanner.TokenValue(reader).text(), "latin1").toString("base64"),
  }, {
    Valid: sample.Valid, End: sample.End, Flags: sample.Flags, Value: sample.Value,
  }, "identifier " + sample.Text + " variant " + sample.Variant);
}
for (const sample of expected.Scans) {
  const input = bytes(sample.Text);
  const errors = [];
  const label = JSON.stringify([input.text(), sample.Skip, sample.JSX]);
  Scanner.Reset(reader);
  Scanner.SetText(reader, input);
  Scanner.SetSkipTrivia(reader, sample.Skip);
  if (sample.JSX) {
    Scanner.SetLanguageVariant(reader, LanguageVariantJSX);
    Scanner.SetSkipJSDocLeadingAsterisks(reader, true);
  }
  Scanner.SetOnError(reader, new scanner.ErrorCallback((message, start, length, args) => {
    errors.push([Message.Code(message), start, length, args.length, Scanner.TokenEnd(reader), Scanner.TokenFlags(reader)]);
  }));
  for (const token of sample.Tokens) {
    const kind = Scanner.Scan(reader);
    assert.equal(Scanner.Token(reader), kind, label);
    assert.deepEqual({
      Kind: kind, Flags: Scanner.TokenFlags(reader),
      FullStart: Scanner.TokenFullStart(reader), Start: Scanner.TokenStart(reader), End: Scanner.TokenEnd(reader),
      Directives: Scanner.CommentDirectives(reader).length,
      Value: Buffer.from(Scanner.TokenValue(reader).text(), "latin1").toString("base64"),
    }, token, label);
  }
  const directives = Scanner.CommentDirectives(reader);
  assert.deepEqual(Array.from({ length: directives.length }, (_, index) => {
    const directive = directives.get(index);
    return [TextRange.Pos(directive.Loc), TextRange.End(directive.Loc), directive.Kind];
  }), sample.Directives ?? [], label);
  assert.deepEqual(errors, sample.Errors ?? [], label);
}
for (const { Text, Start, Index, Size } of expected.Imports) {
  assert.deepEqual(findImportOrRequire(bytes(Text), Start), [Index, Size], "import bytes " + Text);
}

const owner = location(Binder.$zero());
const node = location(Node.$zero());
const first = Binder.newSingleDeclaration(owner, node);
const second = Binder.newSingleDeclaration(owner, undefined);
assert.equal(first.get(0) === node, true);
assert.equal(second.get(0) === undefined, true);
const alias = first.slice(0, null, null);
alias.set(0, undefined);
const appended = second.appendOne(undefined, node);
appended.set(0, node);
assert.equal(first.get(0) === undefined, true);
assert.equal(second.get(0) === undefined, true);
assert.equal(appended.get(1) === node, true);
assert.deepEqual([first.length, first.capacity, second.length, second.capacity, appended.length], expected.Declarations);
checkNil(() => Binder.newSingleDeclaration(undefined, node), expected.BinderNil);

await removeSuccessfulScratchTree(root, scratch);
console.log(`source fast paths: ${expected.Words.length} keywords, ${expected.Tags.length} tags, ${expected.Scans.length} scans, ${expected.Imports.length} imports and declaration slices match native`);
