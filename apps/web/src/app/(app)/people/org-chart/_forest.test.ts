import { describe, expect, it } from 'vitest'
import { buildOrgForest, organisationPath, type OrgPerson, type OrgNode } from './_forest'

const person = (id: string, managerPersonId: string | null): OrgPerson => ({
  id,
  managerPersonId,
  firstName: id,
  lastName: 'Fixture',
  jobTitle: 'Manager',
})
const flatten = (roots: OrgNode[]): string[] =>
  roots.flatMap((root) => [root.id, ...flatten(root.reports)])

describe('organisation chart', () => {
  it('retains every person once and creates a serializable forest for manager cycles', () => {
    const roots = buildOrgForest([
      person('a', 'b'),
      person('b', 'a'),
      person('c', 'b'),
      person('d', 'd'),
    ])
    expect(flatten(roots).sort()).toEqual(['a', 'b', 'c', 'd'])
    expect(roots.some((root) => root.inCycle)).toBe(true)
    expect(() => JSON.stringify(roots)).not.toThrow()
  })
  it('never invents reporting relationships from titles or missing managers', () => {
    const roots = buildOrgForest([person('a', 'hidden'), person('b', null)])
    expect(roots).toHaveLength(2)
    expect(roots[0]?.managerOutsideView).toBe(true)
    expect(buildOrgForest([person('a', null)], 'hidden')).toEqual([])
  })
  it('preserves explicit reporting subtrees and multiple property labels', () => {
    const roots = buildOrgForest(
      [
        { ...person('a', null), locations: ['North / Hotel A', 'South / Hotel B'] },
        person('b', 'a'),
        person('c', 'b'),
      ],
      'b',
    )
    expect(flatten(roots)).toEqual(['b', 'c'])
    expect(buildOrgForest([{ ...person('a', null), locations: ['A', 'B'] }])[0]?.locations).toEqual(
      ['A', 'B'],
    )
  })
  it('uses only visible organisation ancestors and terminates on malformed cycles', () => {
    expect(
      organisationPath(
        'site',
        new Map([
          ['site', { name: 'Hotel', parentId: 'org' }],
          ['org', { name: 'Organisation', parentId: null }],
        ]),
      ),
    ).toBe('Organisation / Hotel')
    expect(
      organisationPath('site', new Map([['site', { name: 'Hotel', parentId: 'hidden' }]])),
    ).toBe('Hotel')
    expect(
      organisationPath(
        'a',
        new Map([
          ['a', { name: 'A', parentId: 'b' }],
          ['b', { name: 'B', parentId: 'a' }],
        ]),
      ),
    ).toBe('B / A')
  })
})
