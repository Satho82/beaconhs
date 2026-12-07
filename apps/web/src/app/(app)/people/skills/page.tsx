import Link from 'next/link'
import { and, asc, count, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm'
import {
  people,
  trainingSkillAssignments,
  trainingSkillTypes,
  trainingExtraFields,
} from '@beaconhs/db/schema'
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  PageHeader,
  Select,
} from '@beaconhs/ui'
import { requireModuleManage } from '@/lib/module-admin/guard'
import { parseListParams, pickString, isUuid } from '@/lib/list-params'
import { ListPageLayout } from '@/components/page-layout'
import { SearchInput } from '@/components/search-input'
import { FilterChips } from '@/components/filter-bar'
import { Pagination } from '@/components/pagination'
import { PeopleActionForm } from '../_components/action-form'
import { assignPersonSkill, recordCompetencyAssessment } from './_actions'

export const metadata = { title: 'Skills & competencies' }
export const dynamic = 'force-dynamic'

export default async function PeopleSkillsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const params = parseListParams(sp, {
    perPage: 10,
    sort: 'date',
    dir: 'desc',
    allowedSorts: ['date'],
  })
  const ctx = await requireModuleManage('training')
  const personId = pickString(sp.person)
  const status = pickString(sp.status)
  const { rows, total, types, peopleOptions, assessments } = await ctx.db(async (tx) => {
    const filters = and(
      eq(trainingSkillAssignments.tenantId, ctx.tenantId),
      isNull(trainingSkillAssignments.deletedAt),
      isNull(people.deletedAt),
      personId ? (isUuid(personId) ? eq(people.id, personId) : sql`false`) : undefined,
      params.q
        ? or(
            ilike(people.firstName, `%${params.q}%`),
            ilike(people.lastName, `%${params.q}%`),
            ilike(trainingSkillTypes.name, `%${params.q}%`),
          )
        : undefined,
      status === 'expired'
        ? sql`${trainingSkillAssignments.expiresOn} < current_date`
        : status === 'current'
          ? sql`(${trainingSkillAssignments.expiresOn} is null or ${trainingSkillAssignments.expiresOn} >= current_date)`
          : undefined,
    )
    const [tot] = await tx
      .select({ c: count() })
      .from(trainingSkillAssignments)
      .innerJoin(people, eq(people.id, trainingSkillAssignments.personId))
      .innerJoin(
        trainingSkillTypes,
        eq(trainingSkillTypes.id, trainingSkillAssignments.skillTypeId),
      )
      .where(filters)
    const rows = await tx
      .select({
        assignment: trainingSkillAssignments,
        firstName: people.firstName,
        lastName: people.lastName,
        skill: trainingSkillTypes.name,
      })
      .from(trainingSkillAssignments)
      .innerJoin(people, eq(people.id, trainingSkillAssignments.personId))
      .innerJoin(
        trainingSkillTypes,
        eq(trainingSkillTypes.id, trainingSkillAssignments.skillTypeId),
      )
      .where(filters)
      .orderBy(desc(trainingSkillAssignments.createdAt), asc(trainingSkillAssignments.id))
      .limit(params.perPage)
      .offset((params.page - 1) * params.perPage)
    const types = await tx
      .select({ id: trainingSkillTypes.id, name: trainingSkillTypes.name })
      .from(trainingSkillTypes)
      .where(eq(trainingSkillTypes.tenantId, ctx.tenantId))
      .orderBy(asc(trainingSkillTypes.name))
    const peopleOptions = await tx
      .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
      .from(people)
      .where(
        and(
          eq(people.tenantId, ctx.tenantId),
          eq(people.status, 'active'),
          isNull(people.deletedAt),
        ),
      )
      .orderBy(asc(people.lastName), asc(people.firstName))
    const assessments = rows.length
      ? await tx
          .select()
          .from(trainingExtraFields)
          .where(
            and(
              eq(trainingExtraFields.tenantId, ctx.tenantId),
              sql`${trainingExtraFields.skillAssignmentId} in (${sql.join(
                rows.map((r) => sql`${r.assignment.id}::uuid`),
                sql`, `,
              )})`,
              sql`lower(${trainingExtraFields.fieldKey}) in ('competency level', 'assessment date')`,
            ),
          )
      : []
    return { rows, total: Number(tot?.c ?? 0), types, peopleOptions, assessments }
  })
  return (
    <ListPageLayout
      header={
        <>
          <PageHeader
            title="Skills & competencies"
            description="Manage existing Training skills, evidence and manager assessments."
            actions={
              <div className="flex gap-2">
                <Link href="/people">
                  <Button variant="outline">People directory</Button>
                </Link>
                <Link href="/training/skills/types">
                  <Button variant="outline">Skills catalogue</Button>
                </Link>
              </div>
            }
          />
          <div className="flex flex-wrap gap-3">
            <SearchInput placeholder="Search person or skill…" />
            <FilterChips
              basePath="/people/skills"
              currentParams={sp}
              paramKey="status"
              label="Validity"
              options={[
                { value: 'current', label: 'Current' },
                { value: 'expired', label: 'Expired' },
              ]}
            />
            {personId && <Link href="/people/skills">All visible people</Link>}
          </div>
        </>
      }
    >
      {!ctx.impersonation && (
        <details className="mb-5 rounded-md border p-4">
          <summary className="cursor-pointer font-medium">Assign skill to person</summary>
          <div className="mt-3">
            <PeopleActionForm action={assignPersonSkill} label="Assign skill">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  Person
                  <Select name="personId" defaultValue={personId ?? ''} required>
                    <option value="" disabled>
                      Select person
                    </option>
                    {peopleOptions.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.firstName} {person.lastName}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="text-sm">
                  Skill
                  <Select name="skillTypeId" defaultValue="" required>
                    <option value="" disabled>
                      Select skill
                    </option>
                    {types.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="text-sm">
                  Granted date
                  <Input name="grantedOn" type="date" required />
                </label>
                <label className="text-sm">
                  Expiry date (optional)
                  <Input name="expiresOn" type="date" />
                </label>
              </div>
            </PeopleActionForm>
          </div>
        </details>
      )}
      {!rows.length && <p>No matching skill assignments in your current scope.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {rows.map(({ assignment, firstName, lastName, skill }) => {
          const fields = assessments.filter((field) => field.skillAssignmentId === assignment.id)
          const level =
            fields.find((field) => field.fieldKey.toLowerCase() === 'competency level')
              ?.fieldValue ?? ''
          const date =
            fields.find((field) => field.fieldKey.toLowerCase() === 'assessment date')
              ?.fieldValue ?? ''
          return (
            <Card key={assignment.id}>
              <CardHeader>
                <CardTitle>{skill}</CardTitle>
                <Link href={`/people/${assignment.personId}`}>
                  {firstName} {lastName}
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm">
                  Granted {assignment.grantedOn} · Expiry {assignment.expiresOn ?? 'No expiry'}
                </p>
                <p className="text-sm">
                  Competency: {level || 'Not assessed'}
                  {date ? ` · Assessed ${date}` : ''}
                </p>
                <div className="flex flex-wrap gap-3 text-sm">
                  <Link href={`/training/skills/${assignment.id}?tab=files`}>
                    Evidence & certificates
                  </Link>
                  <Link href={`/training/skills/${assignment.id}?tab=activity`}>Audit history</Link>
                  <Link href={`/training/skills/${assignment.id}`}>Edit / renew</Link>
                </div>
                {!ctx.impersonation && (
                  <details>
                    <summary className="cursor-pointer text-sm font-medium">
                      Record manager assessment
                    </summary>
                    <div className="mt-3">
                      <PeopleActionForm
                        action={recordCompetencyAssessment}
                        label="Verify and record assessment"
                      >
                        <input type="hidden" name="assignmentId" value={assignment.id} />
                        <label className="text-sm">
                          Competency level
                          <Select name="level" defaultValue={level || ''} required>
                            <option value="" disabled>
                              Select level
                            </option>
                            {['Awareness', 'Supervised', 'Competent', 'Expert'].map((value) => (
                              <option key={value}>{value}</option>
                            ))}
                          </Select>
                        </label>
                        <label className="text-sm">
                          Assessment date
                          <Input name="assessedOn" type="date" defaultValue={date} required />
                        </label>
                        <p className="text-xs text-slate-500">
                          Your identity and this assessment are recorded in audit history. Later
                          edits do not change that historical verification.
                        </p>
                      </PeopleActionForm>
                    </div>
                  </details>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
      <Pagination
        basePath="/people/skills"
        currentParams={sp}
        total={total}
        page={params.page}
        perPage={params.perPage}
      />
    </ListPageLayout>
  )
}
