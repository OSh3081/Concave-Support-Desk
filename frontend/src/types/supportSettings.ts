import type { TicketCategory, TicketPriority } from './tickets'

export type SupportSettings = {
  category_priorities: Record<TicketCategory, TicketPriority>
  tat_hours: Record<TicketPriority, number>
  reopen_window_days: number
  max_reopens: number
}

export type CategoryPriorityUpdate = {
  default_priority: TicketPriority
}

export type TATHoursUpdate = {
  resolution_hours: number
}

export type ReopeningPolicyUpdate = {
  reopen_window_days: number
  max_reopens: number
}
