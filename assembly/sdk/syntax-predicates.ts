import {
  IsDeclarationNameOrImportPropertyName, IsPartOfTypeNode, IsRightSideOfQualifiedNameOrPropertyAccess,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import * as syntax from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import * as kind from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";
import type { SyntaxPredicates } from "./syntax-api.js";
import type { NodeRef } from "./syntax.js";
import type { Node } from "./api.js";

function keywordType(node: NodeRef) {
  switch (node.value.Kind) {
    case kind.KindAnyKeyword:
    case kind.KindBigIntKeyword:
    case kind.KindBooleanKeyword:
    case kind.KindIntrinsicKeyword:
    case kind.KindNeverKeyword:
    case kind.KindNumberKeyword:
    case kind.KindObjectKeyword:
    case kind.KindStringKeyword:
    case kind.KindSymbolKeyword:
    case kind.KindUndefinedKeyword:
    case kind.KindUnknownKeyword:
    case kind.KindVoidKeyword:
      return true;
    default:
      return false;
  }
}

export function syntaxPredicates(require: (node: Node) => NodeRef): SyntaxPredicates {
  function test(predicate: (node: NodeRef) => boolean) {
    return (node: Node | undefined) => node !== undefined && predicate(require(node));
  }
  return {
    IsDeclarationNameOrImportPropertyName: test(IsDeclarationNameOrImportPropertyName),
    IsRightSideOfQualifiedNameOrPropertyAccess: test(IsRightSideOfQualifiedNameOrPropertyAccess),
    IsPartOfTypeNode: test(IsPartOfTypeNode),
    IsArrayBindingPattern: test(syntax.IsArrayBindingPattern),
    IsArrayLiteralExpression: test(syntax.IsArrayLiteralExpression),
    IsArrayTypeNode: test(node => node.value.Kind === kind.KindArrayType),
    IsArrowFunction: test(syntax.IsArrowFunction),
    IsAsExpression: test(syntax.IsAsExpression),
    IsAwaitExpression: test(syntax.IsAwaitExpression),
    IsBigIntLiteral: test(syntax.IsBigIntLiteral),
    IsBinaryExpression: test(syntax.IsBinaryExpression),
    IsBindingElement: test(syntax.IsBindingElement),
    IsBlock: test(syntax.IsBlock),
    IsBreakStatement: test(node => node.value.Kind === kind.KindBreakStatement),
    IsCallExpression: test(syntax.IsCallExpression),
    IsCaseBlock: test(node => node.value.Kind === kind.KindCaseBlock),
    IsCaseClause: test(syntax.IsCaseClause),
    IsCatchClause: test(syntax.IsCatchClause),
    IsClassDeclaration: test(syntax.IsClassDeclaration),
    IsClassExpression: test(syntax.IsClassExpression),
    IsClassStaticBlockDeclaration: test(syntax.IsClassStaticBlockDeclaration),
    IsComputedPropertyName: test(syntax.IsComputedPropertyName),
    IsConditionalExpression: test(syntax.IsConditionalExpression),
    IsConditionalTypeNode: test(syntax.IsConditionalTypeNode),
    IsConstructorDeclaration: test(syntax.IsConstructorDeclaration),
    IsConstructorTypeNode: test(syntax.IsConstructorTypeNode),
    IsContinueStatement: test(node => node.value.Kind === kind.KindContinueStatement),
    IsDecorator: test(syntax.IsDecorator),
    IsDefaultClause: test(syntax.IsDefaultClause),
    IsDeleteExpression: test(node => node.value.Kind === kind.KindDeleteExpression),
    IsDoStatement: test(node => node.value.Kind === kind.KindDoStatement),
    IsElementAccessExpression: test(syntax.IsElementAccessExpression),
    IsEnumDeclaration: test(syntax.IsEnumDeclaration),
    IsEnumMember: test(syntax.IsEnumMember),
    IsExportAssignment: test(syntax.IsExportAssignment),
    IsExportDeclaration: test(syntax.IsExportDeclaration),
    IsExportSpecifier: test(syntax.IsExportSpecifier),
    IsExpressionStatement: test(syntax.IsExpressionStatement),
    IsExpressionWithTypeArguments: test(syntax.IsExpressionWithTypeArguments),
    IsForInStatement: test(syntax.IsForInStatement),
    IsForOfStatement: test(syntax.IsForOfStatement),
    IsForStatement: test(syntax.IsForStatement),
    IsFunctionDeclaration: test(syntax.IsFunctionDeclaration),
    IsFunctionExpression: test(syntax.IsFunctionExpression),
    IsFunctionTypeNode: test(syntax.IsFunctionTypeNode),
    IsGetAccessorDeclaration: test(syntax.IsGetAccessorDeclaration),
    IsHeritageClause: test(syntax.IsHeritageClause),
    IsIdentifier: test(syntax.IsIdentifier),
    IsIfStatement: test(syntax.IsIfStatement),
    IsImportClause: test(syntax.IsImportClause),
    IsImportDeclaration: test(syntax.IsImportDeclaration),
    IsImportSpecifier: test(syntax.IsImportSpecifier),
    IsImportTypeNode: test(syntax.IsImportTypeNode),
    IsIndexSignatureDeclaration: test(syntax.IsIndexSignatureDeclaration),
    IsIndexedAccessTypeNode: test(syntax.IsIndexedAccessTypeNode),
    IsInferTypeNode: test(syntax.IsInferTypeNode),
    IsInterfaceDeclaration: test(syntax.IsInterfaceDeclaration),
    IsIntersectionTypeNode: test(syntax.IsIntersectionTypeNode),
    IsKeywordTypeNode: test(keywordType),
    IsLabeledStatement: test(syntax.IsLabeledStatement),
    IsLiteralTypeNode: test(syntax.IsLiteralTypeNode),
    IsMappedTypeNode: test(syntax.IsMappedTypeNode),
    IsMethodDeclaration: test(syntax.IsMethodDeclaration),
    IsMethodSignatureDeclaration: test(syntax.IsMethodSignatureDeclaration),
    IsModuleBlock: test(syntax.IsModuleBlock),
    IsNamedExports: test(syntax.IsNamedExports),
    IsNamedImports: test(syntax.IsNamedImports),
    IsNamedTupleMember: test(syntax.IsNamedTupleMember),
    IsNamespaceExport: test(syntax.IsNamespaceExport),
    IsNamespaceImport: test(syntax.IsNamespaceImport),
    IsNewExpression: test(syntax.IsNewExpression),
    IsNoSubstitutionTemplateLiteral: test(syntax.IsNoSubstitutionTemplateLiteral),
    IsNonNullExpression: test(syntax.IsNonNullExpression),
    IsNumericLiteral: test(syntax.IsNumericLiteral),
    IsObjectBindingPattern: test(syntax.IsObjectBindingPattern),
    IsObjectLiteralExpression: test(syntax.IsObjectLiteralExpression),
    IsOmittedExpression: test(syntax.IsOmittedExpression),
    IsOptionalTypeNode: test(syntax.IsOptionalTypeNode),
    IsParameterDeclaration: test(syntax.IsParameterDeclaration),
    IsParenthesizedExpression: test(syntax.IsParenthesizedExpression),
    IsParenthesizedTypeNode: test(syntax.IsParenthesizedTypeNode),
    IsPostfixUnaryExpression: test(syntax.IsPostfixUnaryExpression),
    IsPrefixUnaryExpression: test(syntax.IsPrefixUnaryExpression),
    IsPrivateIdentifier: test(syntax.IsPrivateIdentifier),
    IsPropertyAccessExpression: test(syntax.IsPropertyAccessExpression),
    IsPropertyAssignment: test(syntax.IsPropertyAssignment),
    IsPropertyDeclaration: test(syntax.IsPropertyDeclaration),
    IsPropertySignatureDeclaration: test(syntax.IsPropertySignatureDeclaration),
    IsQualifiedName: test(syntax.IsQualifiedName),
    IsRegularExpressionLiteral: test(syntax.IsRegularExpressionLiteral),
    IsRestTypeNode: test(syntax.IsRestTypeNode),
    IsReturnStatement: test(syntax.IsReturnStatement),
    IsSatisfiesExpression: test(syntax.IsSatisfiesExpression),
    IsSemicolonClassElement: test(node => node.value.Kind === kind.KindSemicolonClassElement),
    IsSetAccessorDeclaration: test(syntax.IsSetAccessorDeclaration),
    IsShorthandPropertyAssignment: test(syntax.IsShorthandPropertyAssignment),
    IsSourceFile: test(syntax.IsSourceFile),
    IsSpreadAssignment: test(syntax.IsSpreadAssignment),
    IsSpreadElement: test(syntax.IsSpreadElement),
    IsStringLiteral: test(syntax.IsStringLiteral),
    IsSwitchStatement: test(syntax.IsSwitchStatement),
    IsTemplateExpression: test(syntax.IsTemplateExpression),
    IsTemplateLiteralTypeNode: test(node => node.value.Kind === kind.KindTemplateLiteralType),
    IsTemplateSpan: test(syntax.IsTemplateSpan),
    IsThisTypeNode: test(syntax.IsThisTypeNode),
    IsThrowStatement: test(syntax.IsThrowStatement),
    IsTryStatement: test(syntax.IsTryStatement),
    IsTupleTypeNode: test(syntax.IsTupleTypeNode),
    IsTypeAliasDeclaration: test(syntax.IsTypeAliasDeclaration),
    IsTypeAssertion: test(node => node.value.Kind === kind.KindTypeAssertionExpression),
    IsTypeLiteralNode: test(syntax.IsTypeLiteralNode),
    IsTypeOfExpression: test(syntax.IsTypeOfExpression),
    IsTypeOperatorNode: test(syntax.IsTypeOperatorNode),
    IsTypeParameterDeclaration: test(syntax.IsTypeParameterDeclaration),
    IsTypeQueryNode: test(syntax.IsTypeQueryNode),
    IsTypeReferenceNode: test(syntax.IsTypeReferenceNode),
    IsUnionTypeNode: test(syntax.IsUnionTypeNode),
    IsVariableDeclaration: test(syntax.IsVariableDeclaration),
    IsVariableDeclarationList: test(syntax.IsVariableDeclarationList),
    IsVariableStatement: test(syntax.IsVariableStatement),
    IsVoidExpression: test(syntax.IsVoidExpression),
    IsWhileStatement: test(node => node.value.Kind === kind.KindWhileStatement),
    IsYieldExpression: test(syntax.IsYieldExpression),
  };
}
