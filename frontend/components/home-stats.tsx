'use client'

import { useEffect, useState } from 'react'
import { API_BASE_URL } from '@/lib/api'

interface LiveStats {
  total_events: number
  total_files: number
  events_by_category: Record<string, number>
}

export function HomeStats() {
  const [stats, setStats] = useState<LiveStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/stats/`, { cache: 'no-store' })
        if (!res.ok) return
        const data = await res.json()
        if (active) setStats(data)
      } catch {
        // Leave null when backend is offline — never display mock values
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [])

  const categoryCount = stats ? Object.keys(stats.events_by_category || {}).length : null

  const items = [
    {
      label: 'Indexed Events',
      value: loading ? '...' : stats ? stats.total_events.toLocaleString() : '—',
    },
    {
      label: 'Evidence Files',
      value: loading ? '...' : stats ? stats.total_files.toLocaleString() : '—',
    },
    {
      label: 'Event Categories',
      value: loading ? '...' : categoryCount !== null ? categoryCount.toString() : '—',
    },
  ]

  return (
    <section className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 mb-8 sm:mb-10">
      {items.map((stat) => (
        <div
          key={stat.label}
          className="p-3.5 sm:p-4 rounded-xl border border-border bg-card/50 backdrop-blur-sm text-center"
        >
          <div className="text-xl sm:text-2xl font-bold tracking-tight mb-0.5">{stat.value}</div>
          <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest">
            {stat.label}
          </div>
        </div>
      ))}
    </section>
  )
}
