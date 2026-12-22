import { parseImportRows, type ImportDataset } from '@/lib/imports/engine'
export type PlannerImportRow = {
  title: string
  responsible: string
  frequency: string
  firstDueOn: string
  instructions: string
  evidencePolicy: string
}
const dataset: ImportDataset<PlannerImportRow> = {
  id: 'compliance-planner',
  columns: ['check', 'responsible', 'frequency', 'first due date', 'instructions', 'evidence'],
  requiredColumns: ['check', 'responsible', 'frequency', 'first due date'],
  map: (row) => ({
    title: row.check ?? '',
    responsible: row.responsible ?? '',
    frequency: row.frequency ?? '',
    firstDueOn: row['first due date'] ?? '',
    instructions: row.instructions ?? '',
    evidencePolicy: row.evidence ?? 'either',
  }),
  validate: () => [],
}
const frequency: Record<string, string> = {
  weekly: 'weekly',
  monthly: 'monthly',
  quarterly: 'quarterly',
  'every 3 months': 'quarterly',
  'every 6 months': 'six_monthly',
  'six monthly': 'six_monthly',
  six_monthly: 'six_monthly',
  yearly: 'yearly',
  'every 12 months': 'yearly',
  annual: 'yearly',
  annually: 'yearly',
}
const evidence: Record<string, string> = {
  either: 'either',
  signed: 'signed',
  document: 'document',
  both: 'both',
}
export function parsePlannerImport(csv: string): { rows: PlannerImportRow[]; errors: string[] } {
  const input = parseImportRows(csv, dataset)
  if (input.length === 0 || input.length > 200)
    throw new Error('Import must contain between 1 and 200 rows.')
  const errors: string[] = []
  const seen = new Set<string>()
  const rows = input.map(({ sourceRowNumber, values }) => {
    const raw = dataset.map(values)
    const result = {
      ...raw,
      frequency: frequency[raw.frequency.toLowerCase()] ?? '',
      evidencePolicy: evidence[(raw.evidencePolicy || 'either').toLowerCase()] ?? '',
    }
    const d = new Date(result.firstDueOn + 'T00:00:00.000Z')
    if (!result.title || result.title.length > 200)
      errors.push(`Row ${sourceRowNumber}: enter a check name up to 200 characters.`)
    const key = result.title.toLocaleLowerCase()
    if (seen.has(key)) errors.push(`Row ${sourceRowNumber}: check name is duplicated in this file.`)
    seen.add(key)
    if (!result.frequency) errors.push(`Row ${sourceRowNumber}: frequency is invalid.`)
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(result.firstDueOn) ||
      !Number.isFinite(d.getTime()) ||
      d.toISOString().slice(0, 10) !== result.firstDueOn ||
      d.getUTCFullYear() < 1900 ||
      d.getUTCFullYear() >= 9998
    )
      errors.push(`Row ${sourceRowNumber}: first due date must be YYYY-MM-DD.`)
    if (!result.evidencePolicy)
      errors.push(`Row ${sourceRowNumber}: evidence must be signed, document, either or both.`)
    if (result.responsible.length > 200 || result.instructions.length > 4000)
      errors.push(`Row ${sourceRowNumber}: text is too long.`)
    return result
  })
  return { rows, errors }
}
