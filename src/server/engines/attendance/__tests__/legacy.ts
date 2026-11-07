import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

export interface LegacyRecord {
  date: string;
  check_in: string;
  check_out: string;
}

export interface LegacyStats {
  workingDays: number;
  totalWorkingHours: number;
  overtimeHours: number;
  extendedHours: number;
  nightHours: number;
  holidayHours: number;
}

// Execute the original hook's calculation statements, without its Firebase/React IO.
// AST boundaries keep this evidence tied to the old implementation, not a rewrite.
export function runLegacyAttendance(records: LegacyRecord[]): LegacyStats {
  const path = resolve('src/hooks/paystub/usePayStubAttendance.ts');
  const source = readFileSync(path, 'utf8');
  const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  let calculation = '';
  function visit(node: ts.Node) {
    if (ts.isBlock(node)) {
      const start = node.statements.findIndex(statement =>
        ts.isVariableStatement(statement) && statement.declarationList.declarations.some(
          declaration => declaration.name.getText(ast) === 'workingDays'
        )
      );
      const end = node.statements.findIndex(statement =>
        ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression) &&
        statement.expression.expression.getText(ast) === 'setAttStats'
      );
      if (start >= 0 && end > start) {
        calculation = source.slice(node.statements[start].getStart(ast), node.statements[end].end);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  if (!calculation) throw new Error('Legacy calculation block was not found');
  const javascript = ts.transpileModule(calculation, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let result: LegacyStats | undefined;
  const execute = new Function('monthRecords', 'statutoryHolidayDates', 'setAttStats', javascript);
  execute(records, new Set(), (stats: LegacyStats) => { result = stats; });
  if (!result) throw new Error('Legacy calculation did not produce a result');
  return result;
}
