import apiClient from './apiClient'
import type { CategoryPriorityUpdate, ReopeningPolicyUpdate, SupportSettings, TATHoursUpdate } from '../types/supportSettings'
import type { TicketCategory, TicketPriority } from '../types/tickets'

export async function getSupportSettings(): Promise<SupportSettings> {
  const { data } = await apiClient.get<SupportSettings>('/support/settings')
  return data
}

export async function updateCategoryPriority(
  category: TicketCategory,
  payload: CategoryPriorityUpdate,
): Promise<SupportSettings> {
  const { data } = await apiClient.patch<SupportSettings>(`/support/settings/categories/${category}`, payload)
  return data
}

export async function updateTATHours(
  priority: TicketPriority,
  payload: TATHoursUpdate,
): Promise<SupportSettings> {
  const { data } = await apiClient.patch<SupportSettings>(`/support/settings/tat/${priority}`, payload)
  return data
}

export async function updateReopenSettings(payload: ReopeningPolicyUpdate): Promise<SupportSettings> {
  const { data } = await apiClient.patch<SupportSettings>('/support/settings/reopen', payload)
  return data
}
