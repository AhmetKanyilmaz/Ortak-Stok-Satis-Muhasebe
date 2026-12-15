const fs = require('fs');
const path = require('path');

/**
 * Inlines `import sql from './0000_init.sql'` as a string constant at compile time
 * for Drizzle Expo SQLite migrations in both Metro and Jest.
 */
module.exports = function babelInlineSqlPlugin({ types: t }) {
  return {
    name: 'babel-inline-sql',
    visitor: {
      ImportDeclaration(importPath, state) {
        const sourceValue = importPath.node.source.value;
        if (typeof sourceValue !== 'string' || !sourceValue.endsWith('.sql')) {
          return;
        }
        const filename = state.filename || (state.file && state.file.opts && state.file.opts.filename);
        if (!filename) {
          throw new Error(`babel-inline-sql requires state.filename to resolve ${sourceValue}`);
        }
        const resolvedSqlPath = path.resolve(path.dirname(filename), sourceValue);
        const sqlText = fs.readFileSync(resolvedSqlPath, 'utf8');
        const defaultSpecifier = importPath.node.specifiers.find((s) =>
          t.isImportDefaultSpecifier(s),
        );
        if (!defaultSpecifier) {
          importPath.remove();
          return;
        }
        importPath.replaceWith(
          t.variableDeclaration('const', [
            t.variableDeclarator(defaultSpecifier.local, t.stringLiteral(sqlText)),
          ]),
        );
      },
    },
  };
};
