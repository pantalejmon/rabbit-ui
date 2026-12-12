import { basename } from 'node:path';

/** Roles a file without a class may take (CLAUDE.md#file-names). */
const ROLES = ['dto', 'logic', 'util', 'constants', 'schema', 'routes', 'api', 'worker'];
const KEBAB = '[a-z0-9]+(?:-[a-z0-9]+)*';
const ROLE_FILE = new RegExp(`^${KEBAB}\\.(?:${ROLES.join('|')})\\.ts$`);
/** Files named by their ecosystem: tests, entry points, tool config, React components and hooks. */
const ECOSYSTEM = [
  new RegExp(`^${KEBAB}(?:\\.[a-z0-9-]+)*\\.(?:it\\.)?test\\.tsx?$`),
  new RegExp(`^${KEBAB}\\.fixture\\.tsx?$`),
  /^(?:main|app)\.tsx?$/,
  /^App\.tsx$/,
  /\.config\.ts$/,
  /\.d\.ts$/,
  /^[A-Z][A-Za-z0-9]*\.tsx$/,
  /^use[A-Z][A-Za-z0-9]*\.tsx?$/,
];

/** `ConnectionRegistry` → `connection.registry.ts`, `BrokerClientFactory` → `broker-client.factory.ts`. */
export function classFileName(className) {
  const words = className
    .split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)
    .map((word) => word.toLowerCase());
  if (words.length === 1) {
    return `${words[0]}.ts`;
  }
  return `${words.slice(0, -1).join('-')}.${words.at(-1)}.ts`;
}

const isTypeOnly = (statement) =>
  statement.type === 'TSInterfaceDeclaration' ||
  statement.type === 'TSTypeAliasDeclaration' ||
  statement.type === 'TSModuleDeclaration' ||
  (statement.type === 'ImportDeclaration' && statement.importKind === 'type') ||
  (statement.type === 'ExportNamedDeclaration' &&
    (statement.exportKind === 'type' ||
      (statement.declaration && isTypeOnly(statement.declaration))));

/** Names a file after what it holds and keeps exported types in `*.dto.ts` (CLAUDE.md#file-names). */
export const fileNameRule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'File names follow name.role.ts; exported types live in *.dto.ts.' },
    schema: [],
  },
  create(context) {
    const name = basename(context.filename);
    return {
      Program(program) {
        const exportedClasses = program.body
          .filter(
            (statement) =>
              statement.type === 'ExportNamedDeclaration' &&
              statement.declaration?.type === 'ClassDeclaration',
          )
          .map((statement) => statement.declaration.id.name);
        const report = (message) => context.report({ node: program, message });
        // tests, components, hooks and entry points keep their ecosystem's names; the rules on
        // types still apply to them
        const ecosystem = ECOSYSTEM.some((pattern) => pattern.test(name));
        if (ecosystem) {
          // named by their ecosystem
        } else if (exportedClasses.length > 1) {
          report(`One class per file: ${exportedClasses.join(', ')}.`);
        } else if (exportedClasses.length === 1) {
          const expected = classFileName(exportedClasses[0]);
          if (name !== expected) {
            report(`A file holding class ${exportedClasses[0]} is named ${expected}.`);
          }
          for (const statement of program.body) {
            if (
              statement.type === 'ExportNamedDeclaration' &&
              statement.declaration?.type === 'FunctionDeclaration'
            ) {
              context.report({
                node: statement,
                message: `Only the class and its constants are exported here; move ${statement.declaration.id.name} to a .logic.ts or .util.ts.`,
              });
            }
          }
        } else if (!ROLE_FILE.test(name)) {
          report(
            `Name the file name.role.ts with a role of: ${ROLES.join(', ')} – or after the class it holds.`,
          );
        }
        if (name.endsWith('.dto.ts')) {
          const runtime = program.body.find((statement) => !isTypeOnly(statement));
          if (runtime) {
            context.report({
              node: runtime,
              message: 'A .dto.ts holds interfaces and types only.',
            });
          }
        } else {
          for (const statement of program.body) {
            const declaration =
              statement.type === 'ExportNamedDeclaration' ? statement.declaration : undefined;
            if (
              declaration &&
              (declaration.type === 'TSInterfaceDeclaration' ||
                declaration.type === 'TSTypeAliasDeclaration')
            ) {
              context.report({
                node: declaration,
                message: `Exported type ${declaration.id.name} belongs in a .dto.ts.`,
              });
            }
          }
        }
      },
    };
  },
};
