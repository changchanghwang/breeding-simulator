import type { GameState } from '../domain/schema'

/** Builds a bounded extract from the saved world's original records, retaining IDs and dates. */
export class GameMemory {
  constructor(private state: GameState) {}
  recall(instruction: string, closedReport: boolean) {
    const s = this.state
    const latest = s.reports.at(-1)
    const closingEvents = closedReport ? s.events.filter((item) => item.turn === s.turn) : []
    const closingDecisions = closedReport ? s.decisions.filter((item) => item.turn === s.turn) : []
    const searchText = [
      instruction,
      ...closingEvents.map((e) => e.title + ' ' + e.description),
      ...closingDecisions.map((d) => d.title),
      ...(closedReport && latest
        ? [latest.headline, latest.summary, ...latest.drivers, ...latest.risks]
        : []),
    ]
      .join(' ')
      .toLocaleLowerCase('ko-KR')
    const ids = new Set<string>(
      [
        ...closingEvents.flatMap((e) => [e.id, e.actorId]),
        ...closingDecisions.flatMap((d) => [d.id, d.actorId, d.targetId ?? '']),
        ...(closedReport
          ? s.ledger
              .filter((t) => t.turn === s.turn)
              .slice(-10)
              .map((t) => t.reference)
          : []),
      ].filter(Boolean),
    )
    ;[...s.employees, ...s.competitors, ...s.contracts, ...s.projects, ...s.divisions]
      .filter(
        (entity) =>
          searchText.includes(entity.name.toLocaleLowerCase('ko-KR')) ||
          searchText.includes(entity.id.toLocaleLowerCase('ko-KR')),
      )
      .forEach((entity) => ids.add(entity.id))
    const employees = s.employees.filter((person) => ids.has(person.id)).slice(0, 12)
    const competitors = s.competitors.filter((rival) => ids.has(rival.id)).slice(0, 8)
    const contracts = s.contracts.filter((contract) => ids.has(contract.id)).slice(0, 12)
    const projects = s.projects.filter((project) => ids.has(project.id)).slice(0, 12)
    const divisions = s.divisions.filter((division) => ids.has(division.id)).slice(0, 8)
    const named = [...employees, ...competitors, ...contracts, ...projects, ...divisions]
    named.forEach((item) => ids.add(item.id))
    const years = new Set(searchText.match(/(?:19|20|21)\d{2}(?=년|[-/.]|\b)/g) ?? [])
    const yearsAgo = instruction.match(/(\d+)\s*년\s*전/)
    if (yearsAgo) years.add(String(Number(s.date.slice(0, 4)) - Number(yearsAgo[1])))
    const relatedEvents = s.events.filter(
      (e) =>
        ids.has(e.actorId) ||
        ids.has(e.id) ||
        searchText.includes(e.id) ||
        named.some((n) => e.title.includes(n.name)) ||
        (!named.length && years.has(e.date.slice(0, 4))),
    )
    const eventIds = new Set(relatedEvents.map((e) => e.id))
    const decisions = s.decisions.filter(
      (d) =>
        ids.has(d.actorId) ||
        ids.has(d.targetId ?? '') ||
        ids.has(d.id) ||
        eventIds.has(d.eventId ?? '') ||
        named.some((n) => d.title.includes(n.name)) ||
        (!named.length && years.has(d.date.slice(0, 4))),
    )
    decisions.forEach((d) => ids.add(d.id))
    const ledger = s.ledger.filter(
      (t) =>
        ids.has(t.reference) ||
        searchText.includes(t.id) ||
        (!named.length && years.has(t.date.slice(0, 4))),
    )
    const feedback = s.feedback.filter(
      (f) =>
        ids.has(f.employeeId) || ids.has(f.authorId) || (!named.length && years.has(f.date.slice(0, 4))),
    )
    const relevantTurns = new Set(
      [...relatedEvents, ...decisions, ...ledger, ...feedback].map((item) => item.turn),
    )
    const reports = s.reports.filter((r) => relevantTurns.has(r.turn) || years.has(r.date.slice(0, 4)))
    const sections = [
      {
        key: 'events',
        rows: relatedEvents.map(({ id, turn, date, title, cause, actorId, response }) => ({
          id,
          turn,
          date,
          title,
          cause,
          actorId,
          response,
        })),
      },
      { key: 'decisions', rows: decisions },
      { key: 'ledger', rows: ledger },
      { key: 'feedback', rows: feedback },
      {
        key: 'reports',
        rows: reports.map(({ id, turn, date, headline, summary }) => ({
          id,
          turn,
          date,
          headline,
          summary,
        })),
      },
    ]
    const history = Object.fromEntries(
      sections.map(({ key, rows }) => {
        const requested = rows.filter((item) => years.has(item.date.slice(0, 4)))
        const selected = new Map(
          [...requested.slice(0, 3), ...requested.slice(-5), ...rows.slice(0, 2), ...rows.slice(-6)].map(
            (item) => [item.id, item],
          ),
        )
        return [
          key,
          { total: rows.length, records: [...selected.values()].sort((a, b) => a.turn - b.turn) },
        ]
      }),
    )
    return {
      asOf: s.date,
      employees: employees.map(({ id, name, hired, role, annualSalary, status, goal }) => ({
        id,
        name,
        hired,
        role,
        annualSalary,
        status,
        goal,
      })),
      competitors,
      projects,
      contracts,
      divisions: divisions.map((d) => ({ id: d.id, name: d.name, industry: d.industry })),
      history,
    }
  }
}
