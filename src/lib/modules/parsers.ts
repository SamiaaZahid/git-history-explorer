import ts from "typescript";

export interface ParsedImport {
  /** Raw import specifier or module path as written in source code. */
  specifier: string;
  /** Optional imported symbol names (when available). */
  symbols: string[];
  /** Language-specific hint for Python relative imports (number of leading dots). */
  leadingDots?: number;
  /** Whether a Java import is a wildcard (`.*`). */
  isWildcard?: boolean;
}

/**
 * Parses JS/TS import, export-from, require(), and dynamic import() statements using the TypeScript AST.
 */
export function parseJsTsImports(filePath: string, content: string): ParsedImport[] {
  const results: ParsedImport[] = [];
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true
  );

  function addImport(specifier: string, symbols: string[] = []): void {
    const trimmed = specifier.trim();
    if (!trimmed) return;
    results.push({ specifier: trimmed, symbols });
  }

  function extractImportClauseSymbols(clause?: ts.ImportClause): string[] {
    if (!clause) return [];
    const symbols: string[] = [];
    if (clause.name) {
      symbols.push(clause.name.text);
    }
    if (clause.namedBindings) {
      if (ts.isNamespaceImport(clause.namedBindings)) {
        symbols.push(`* as ${clause.namedBindings.name.text}`);
      } else if (ts.isNamedImports(clause.namedBindings)) {
        for (const el of clause.namedBindings.elements) {
          symbols.push(el.name.text);
        }
      }
    }
    return symbols;
  }

  function visit(node: ts.Node): void {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      addImport(
        node.moduleSpecifier.text,
        extractImportClauseSymbols(node.importClause)
      );
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const symbols: string[] = [];
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const el of node.exportClause.elements) {
          symbols.push(el.name.text);
        }
      }
      addImport(node.moduleSpecifier.text, symbols);
    } else if (ts.isCallExpression(node)) {
      const firstArg = node.arguments[0];
      if (firstArg && ts.isStringLiteral(firstArg)) {
        // CommonJS require("...")
        if (
          ts.isIdentifier(node.expression) &&
          node.expression.text === "require"
        ) {
          addImport(firstArg.text);
        }
        // Dynamic import("...")
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          addImport(firstArg.text);
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return results;
}

/**
 * Parses Python `import ...` and `from ... import ...` statements, including relative imports.
 */
export function parsePythonImports(content: string): ParsedImport[] {
  const results: ParsedImport[] = [];
  // Strip triple-quoted strings to avoid false positives in docstrings.
  const stripped = content
    .replace(/"""[\s\S]*?"""/g, "")
    .replace(/'''[\s\S]*?'''/g, "");

  const lines = stripped.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;

    // `from ..pkg.mod import A, B` or `from . import utils`
    const fromMatch = /^from\s+(\.*)\s*([A-Za-z0-9_.]*)\s+import\s+(.+)$/.exec(
      line
    );
    if (fromMatch) {
      const leadingDots = fromMatch[1]?.length ?? 0;
      const modPath = fromMatch[2] ?? "";
      const rawSymbols = fromMatch[3]
        .replace(/[()]/g, "")
        .split(",")
        .map((s) => s.trim().split(/\s+as\s+/)[0]?.trim())
        .filter((s): s is string => Boolean(s));

      if (leadingDots > 0 || modPath) {
        results.push({
          specifier: modPath,
          symbols: rawSymbols,
          leadingDots,
        });
      }
      continue;
    }

    // `import a.b, c.d as cd`
    const importMatch = /^import\s+(.+)$/.exec(line);
    if (importMatch) {
      const parts = importMatch[1].split(",");
      for (const part of parts) {
        const modName = part.trim().split(/\s+as\s+/)[0]?.trim();
        if (modName) {
          results.push({
            specifier: modName,
            symbols: [],
            leadingDots: 0,
          });
        }
      }
    }
  }

  return results;
}

/**
 * Extracts the declared Java `package` name from a `.java` source file, if any.
 */
export function parseJavaPackage(content: string): string | null {
  const cleaned = content
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  const match = /^\s*package\s+([A-Za-z0-9_.]+)\s*;/m.exec(cleaned);
  return match ? match[1] : null;
}

/**
 * Parses Java `import` statements (regular and static, single-class and wildcard).
 */
export function parseJavaImports(content: string): ParsedImport[] {
  const results: ParsedImport[] = [];
  const cleaned = content
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

  const regex = /^\s*import\s+(?:static\s+)?([A-Za-z0-9_.]+)(\.\*)?\s*;/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const fullTarget = match[1];
    const isWildcard = Boolean(match[2]);
    const lastSegment = fullTarget.split(".").pop();
    results.push({
      specifier: fullTarget,
      symbols: lastSegment && !isWildcard ? [lastSegment] : [],
      isWildcard,
    });
  }

  return results;
}
