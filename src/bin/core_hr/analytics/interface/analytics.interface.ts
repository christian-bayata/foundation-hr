export interface AnalyticsPeriod {
  startDate: string;
  endDate: string;
}

export interface AnalyticsPagination {
  count: number;
  page: number;
  limit: number;
}

export interface AnalyticsMonthBucket {
  key: string;
  label: string;
  start: Date;
  end: Date;
}

export interface AnalyticsOverviewSection {
  key: string;
  label: string;
  available: boolean;
  recordCount: number;
  lastActivityAt: string | null;
}

export interface AnalyticsOverview {
  generatedAt: string;
  hasData: boolean;
  sections: AnalyticsOverviewSection[];
}
