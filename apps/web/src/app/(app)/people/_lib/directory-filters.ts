import { sql, type SQL } from 'drizzle-orm'
import { people, peopleAssignments, orgUnits, hospitalityProperties } from '@beaconhs/db/schema'
import { pickString, isUuid } from '@/lib/list-params'
import { primaryPersonTitleName } from '@beaconhs/db'

// Shared by the directory and CSV export. Property predicates require positive,
// current assignment provenance; a hidden assignment never becomes unassigned.
export function workforceFilters(sp: Record<string, string | string[] | undefined>): SQL[] {
  const filters: SQL[] = []
  const role = pickString(sp.role)
  if (role) filters.push(sql`${primaryPersonTitleName(people.id, people.tenantId)} = ${role}`)
  const department = pickString(sp.department)
  if (department) {
    filters.push(
      isUuid(department) ? sql`${people.departmentId} = ${department}::uuid` : sql`false`,
    )
  }
  const kind = pickString(sp.kind)
  if (kind === 'contractor') filters.push(sql`${people.metadata}->>'employmentType' = 'contractor'`)
  if (kind === 'employee')
    filters.push(sql`coalesce(${people.metadata}->>'employmentType', 'employee') = 'employee'`)
  const company = pickString(sp.company)
  const service = pickString(sp.service)
  if (company) filters.push(sql`${people.metadata}->>'company' = ${company}`)
  if (service) filters.push(sql`${people.metadata}->>'serviceCategory' = ${service}`)
  const property = pickString(sp.property)
  if (property) {
    filters.push(
      isUuid(property)
        ? sql`exists (
      select 1 from ${peopleAssignments}
      join ${orgUnits} on ${orgUnits.id} = ${peopleAssignments.orgUnitId}
        and ${orgUnits.tenantId} = ${peopleAssignments.tenantId}
      join ${hospitalityProperties} on ${hospitalityProperties.id}::text = ${orgUnits.metadata}->>'hospitalityPropertyId'
        and ${hospitalityProperties.tenantId} = ${orgUnits.tenantId}
      where ${peopleAssignments.personId} = ${people.id} and ${peopleAssignments.tenantId} = ${people.tenantId}
        and ${hospitalityProperties.id} = ${property}::uuid
        and ${hospitalityProperties.deletedAt} is null and ${orgUnits.deletedAt} is null
        and ${peopleAssignments.validFrom} <= current_date
        and (${peopleAssignments.validTo} is null or ${peopleAssignments.validTo} >= current_date)
    )`
        : sql`false`,
    )
  }
  return filters
}
