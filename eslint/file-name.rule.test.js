import { test } from 'node:test';
import tseslint from 'typescript-eslint';
import { RuleTester } from 'eslint';
import { classFileName, fileNameRule } from './file-name.rule.js';
import assert from 'node:assert/strict';

test('class names map to file names with the last word split off', () => {
  assert.equal(classFileName('ConnectionRegistry'), 'connection.registry.ts');
  assert.equal(classFileName('BrokerClientFactory'), 'broker-client.factory.ts');
  assert.equal(classFileName('KubeApiError'), 'kube-api.error.ts');
  assert.equal(classFileName('Session'), 'session.ts');
});

const tester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

test('file-name rule', () => {
  tester.run('file-name', fileNameRule, {
    valid: [
      {
        filename: 'src/write.guard.ts',
        code: 'export class WriteGuard {}\nexport const LIMIT = 1;',
      },
      {
        filename: 'src/caller.logic.ts',
        code: 'export function brokerScope(): string { return ""; }',
      },
      {
        filename: 'src/caller.dto.ts',
        code: 'import type { A } from "./a";\nexport interface Caller { a: A }\nexport type Id = string;',
      },
      { filename: 'src/PolicyEditor.tsx', code: 'export function PolicyEditor() { return null; }' },
      { filename: 'src/useFocusParam.ts', code: 'export function useFocusParam() {}' },
      { filename: 'test/auth.test.ts', code: 'const value = 1;' },
      { filename: 'test/topology.fixture.ts', code: 'export const fixture = {};' },
      { filename: 'src/main.ts', code: 'export const x = 1;' },
    ],
    invalid: [
      {
        filename: 'src/write-guard.ts',
        code: 'export class WriteGuard {}',
        errors: [{ message: 'A file holding class WriteGuard is named write.guard.ts.' }],
      },
      {
        filename: 'src/two.classes.ts',
        code: 'export class One {}\nexport class Two {}',
        errors: 1,
      },
      {
        filename: 'src/write.guard.ts',
        code: 'export class WriteGuard {}\nexport function helper() {}',
        errors: 1,
      },
      { filename: 'src/helpers.ts', code: 'export const value = 1;', errors: 1 },
      {
        filename: 'src/thing.dto.ts',
        code: 'export interface Thing { a: string }\nexport const value = 1;',
        errors: [{ message: 'A .dto.ts holds interfaces and types only.' }],
      },
      {
        filename: 'src/thing.logic.ts',
        code: 'export interface Thing { a: string }',
        errors: [{ message: 'Exported type Thing belongs in a .dto.ts.' }],
      },
    ],
  });
});
