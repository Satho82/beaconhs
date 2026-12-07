export type OrgPerson = {
  id: string
  firstName: string
  lastName: string
  jobTitle: string | null
  managerPersonId: string | null
  department?: string | null
  locations?: string[]
}
export type OrgNode = OrgPerson & {
  reports: OrgNode[]
  inCycle?: boolean
  managerOutsideView?: boolean
}

// Break invalid edges before sending the tree to the browser. A render-time
// visited set alone cannot serialize a cyclic graph through React Server Components.
export function buildOrgForest(rows: OrgPerson[], focus?: string | null): OrgNode[] {
  const byId = new Map(rows.map((row) => [row.id, { ...row, reports: [] } as OrgNode]))
  const parents = new Map<string, string>()
  for (const node of byId.values()) {
    if (!node.managerPersonId) continue
    if (!byId.has(node.managerPersonId)) {
      node.managerOutsideView = true
      continue
    }
    const seen = new Set([node.id])
    let cursor: string | undefined = node.managerPersonId
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor)
      cursor = parents.get(cursor)
    }
    if (cursor) node.inCycle = true
    else parents.set(node.id, node.managerPersonId)
  }
  for (const [id, parent] of parents) byId.get(parent)!.reports.push(byId.get(id)!)
  if (focus) return byId.has(focus) ? [byId.get(focus)!] : []
  return [...byId.values()].filter((node) => !parents.has(node.id))
}

export function organisationPath(
  id: string,
  units: Map<string, { name: string; parentId: string | null }>,
): string {
  const names: string[] = []
  const seen = new Set<string>()
  let current: string | null = id
  while (current && !seen.has(current)) {
    seen.add(current)
    const unit = units.get(current)
    if (!unit) break
    names.unshift(unit.name)
    current = unit.parentId
  }
  return names.join(' / ')
}
