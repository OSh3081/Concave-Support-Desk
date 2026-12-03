import apiClient from './apiClient'
import type { SupportDashboardMetrics } from '../types/dashboard'

let dashboardRequest: Promise<SupportDashboardMetrics> | null = null

export async function getSupportDashboard(): Promise<SupportDashboardMetrics> {
  if (!dashboardRequest) {
    dashboardRequest = apiClient.get<SupportDashboardMetrics>('/support/dashboard')
      .then(({ data }) => data)
      .finally(() => { dashboardRequest = null })
  }
  return dashboardRequest
}
