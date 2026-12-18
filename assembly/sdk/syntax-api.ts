import type { Node, SourceFile } from "./api.js";
import type { SyntaxViews } from "./syntax-views-api.js";

export interface NodeList {
  readonly Nodes: readonly Node[];
}

export interface ModifierList extends NodeList {
  readonly modifiers: true;
}

type SyntaxTest =
  | "IsDeclarationNameOrImportPropertyName" | "IsRightSideOfQualifiedNameOrPropertyAccess" | "IsPartOfTypeNode"
  | "IsArrayBindingPattern" | "IsArrayLiteralExpression" | "IsArrayTypeNode" | "IsArrowFunction"
  | "IsAsExpression" | "IsAwaitExpression" | "IsBigIntLiteral" | "IsBinaryExpression" | "IsBindingElement"
  | "IsBlock" | "IsBreakStatement" | "IsCallExpression" | "IsCaseBlock" | "IsCaseClause" | "IsCatchClause"
  | "IsClassDeclaration" | "IsClassExpression" | "IsClassStaticBlockDeclaration" | "IsComputedPropertyName"
  | "IsConditionalExpression" | "IsConditionalTypeNode" | "IsConstructorDeclaration" | "IsConstructorTypeNode"
  | "IsContinueStatement" | "IsDecorator" | "IsDefaultClause" | "IsDeleteExpression" | "IsDoStatement"
  | "IsElementAccessExpression" | "IsEnumDeclaration" | "IsEnumMember" | "IsExportAssignment"
  | "IsExportDeclaration" | "IsExportSpecifier" | "IsExpressionStatement" | "IsExpressionWithTypeArguments"
  | "IsForInStatement" | "IsForOfStatement" | "IsForStatement" | "IsFunctionDeclaration" | "IsFunctionExpression"
  | "IsFunctionTypeNode" | "IsGetAccessorDeclaration" | "IsHeritageClause" | "IsIdentifier" | "IsIfStatement"
  | "IsImportClause" | "IsImportDeclaration" | "IsImportSpecifier" | "IsImportTypeNode"
  | "IsIndexSignatureDeclaration" | "IsIndexedAccessTypeNode" | "IsInferTypeNode" | "IsInterfaceDeclaration"
  | "IsIntersectionTypeNode" | "IsKeywordTypeNode" | "IsLabeledStatement" | "IsLiteralTypeNode"
  | "IsMappedTypeNode" | "IsMethodDeclaration" | "IsMethodSignatureDeclaration" | "IsModuleBlock"
  | "IsNamedExports" | "IsNamedImports" | "IsNamedTupleMember" | "IsNamespaceExport" | "IsNamespaceImport"
  | "IsNewExpression" | "IsNoSubstitutionTemplateLiteral" | "IsNonNullExpression" | "IsNumericLiteral"
  | "IsObjectBindingPattern" | "IsObjectLiteralExpression" | "IsOmittedExpression" | "IsOptionalTypeNode"
  | "IsParameterDeclaration" | "IsParenthesizedExpression" | "IsParenthesizedTypeNode"
  | "IsPostfixUnaryExpression" | "IsPrefixUnaryExpression" | "IsPrivateIdentifier" | "IsPropertyAccessExpression"
  | "IsPropertyAssignment" | "IsPropertyDeclaration" | "IsPropertySignatureDeclaration" | "IsQualifiedName"
  | "IsRegularExpressionLiteral" | "IsRestTypeNode" | "IsReturnStatement" | "IsSatisfiesExpression"
  | "IsSemicolonClassElement" | "IsSetAccessorDeclaration" | "IsShorthandPropertyAssignment" | "IsSourceFile"
  | "IsSpreadAssignment" | "IsSpreadElement" | "IsStringLiteral" | "IsSwitchStatement" | "IsTemplateExpression"
  | "IsTemplateLiteralTypeNode" | "IsTemplateSpan" | "IsThisTypeNode" | "IsThrowStatement" | "IsTryStatement"
  | "IsTupleTypeNode" | "IsTypeAliasDeclaration" | "IsTypeAssertion" | "IsTypeLiteralNode" | "IsTypeOfExpression"
  | "IsTypeOperatorNode" | "IsTypeParameterDeclaration" | "IsTypeQueryNode" | "IsTypeReferenceNode"
  | "IsUnionTypeNode" | "IsVariableDeclaration" | "IsVariableDeclarationList" | "IsVariableStatement"
  | "IsVoidExpression" | "IsWhileStatement" | "IsYieldExpression";

export type SyntaxPredicates = Readonly<Record<SyntaxTest, (node: Node | undefined) => boolean>>;
export type Modifier = "public" | "private" | "protected" | "readonly" | "override" | "export" | "abstract"
  | "ambient" | "static" | "async" | "default" | "const" | "accessor";
export type DeclarationKind = "var" | "let" | "const" | "using" | "await using";

export interface SyntaxQueries {
  readonly is: SyntaxPredicates;
  readonly as: SyntaxViews;
  kind(node: Node | undefined): number | undefined;
  kindName(node: Node | undefined): string;
  syntaxKindName(kind: number): string;
  text(node: Node | undefined): string;
  name(node: Node | undefined): Node | undefined;
  body(node: Node | undefined): Node | undefined;
  typeNode(node: Node | undefined): Node | undefined;
  questionToken(node: Node | undefined): Node | undefined;
  members(node: Node | undefined): readonly Node[];
  parameters(node: Node | undefined): readonly Node[];
  typeParameters(node: Node | undefined): readonly Node[];
  arguments(node: Node | undefined): readonly Node[];
  elements(node: Node | undefined): readonly Node[];
  properties(node: Node | undefined): readonly Node[];
  children(node: Node | undefined): readonly Node[];
  modifiers(node: Node | undefined): readonly Node[];
  modifierFlags(node: Node | undefined): number;
  hasModifier(node: Node | undefined, flags: number): boolean;
  hasModifierKind(node: Node | undefined, kind: Modifier): boolean;
  operatorKindName(node: Node | undefined): string | undefined;
  variableDeclarationKind(node: Node | undefined): DeclarationKind | undefined;
  isConstAssertion(node: Node | undefined): boolean;
  extendsHeritageElements(node: Node | undefined): readonly Node[];
  implementsHeritageElements(node: Node | undefined): readonly Node[];
  isTypeOnlyImportDeclaration(node: Node | undefined): boolean;
  isTypeOnlyImportOrExportDeclaration(node: Node | undefined): boolean;
  getSourceFile(node: Node | undefined): SourceFile | undefined;
  getPath(file: SourceFile | undefined): string;
  pos(node: Node): number;
  end(node: Node): number;
  forEachChildUntil(node: Node | undefined, stop: (child: Node) => boolean): boolean;
}
