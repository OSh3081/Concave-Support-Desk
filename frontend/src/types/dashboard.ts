import type { TicketCategory } from './tickets'

export type SupportDashboardMetrics = {
  open_ticket_count: number
  overdue_unresolved_count: number
  escalated_ticket_count: number
  tickets_resolved_today: number
  average_resolution_hours: number | null
  tickets_by_category: Partial<Record<TicketCategory, number>>
}
