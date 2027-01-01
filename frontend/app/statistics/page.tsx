'use client'

import { AppLayout } from '@/components/layout/app-layout'
import { PageHeader } from '@/components/common/page-header'
import { StatCard } from '@/components/common/stat-card'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BarChart3, TrendingUp, Users, Zap, Shield, PieChart as PieIcon, Activity } from 'lucide-react'
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import { useEffect, useState } from 'react'
import { API_BASE_URL } from '@/lib/api'

interface StatsData {
  total_events: number
  total_files: number
  total_techniques: number
  events_by_category: Record<string, number>
  severity_distribution: Record<string, number>
  techniques_list: string[]
}

export default function StatisticsPage() {
  const [stats, setStats] = useState<StatsData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetchStats() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/stats/`, { cache: 'no-store' })
        const data = await response.json()
        setStats(data)
      } catch (error) {
        console.error('Failed to fetch statistics:', error)
      } finally {
        setLoading(false)
      }
    }
    fetchStats()
  }, [])

  const categoryLabels: Record<string, string> = {
    credential_access: 'Cred Access',
    defense_evasion: 'Defense Evasion',
    execution: 'Execution',
    lateral_movement: 'Lateral Move',
    persistence: 'Persistence',
    network_logs: 'Network Logs',
  }

  const categoryData = stats ? Object.entries(stats.events_by_category).map(([name, value]) => ({
    name: categoryLabels[name] || name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    value: value
  })) : []

  const categoryCount = stats ? Object.keys(stats.events_by_category).length : 0

  const severityData = stats ? Object.entries(stats.severity_distribution).map(([name, value]) => ({
    name: name.charAt(0).toUpperCase() + name.slice(1),
    value: value
  })) : []

  const COLORS = ['#1e293b', '#3b82f6', '#10b981', '#f59e0b', '#ef4444'];

  if (loading) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <Activity className="w-10 h-10 text-primary animate-spin" />
          <div className="text-muted-foreground font-medium animate-pulse text-sm">Synchronizing forensic data...</div>
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-4">
        <PageHeader
          title="Statistics & Analytics"
          description="Detailed forensic metric distribution and threat intelligence analysis"
          icon={<BarChart3 className="w-5 h-5 text-primary" />}
        />

        {/* Key Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            title="Total Events"
            value={stats?.total_events.toString() || "0"}
            icon={<Zap className="w-4 h-4 text-muted-foreground" />}
            className="card-professional"
          />
          <StatCard
            title="Evidence Files"
            value={stats?.total_files.toString() || "0"}
            icon={<TrendingUp className="w-4 h-4 text-muted-foreground" />}
            className="card-professional"
          />
          <StatCard
            title="Attack Vectors"
            value={stats?.total_techniques.toString() || "0"}
            icon={<Users className="w-4 h-4 text-muted-foreground" />}
            className="card-professional"
          />
          <StatCard
            title="Event Categories"
            value={categoryCount.toString()}
            icon={<Shield className="w-4 h-4 text-muted-foreground" />}
            className="card-professional"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Category Distribution */}
          <Card className="card-professional overflow-hidden py-0 gap-0">
            <CardHeader className="bg-secondary/30 border-b border-border/50 py-3">
              <CardTitle className="text-xs font-bold tracking-tight">Evidence Categories</CardTitle>
              <CardDescription className="text-[11px]">Distribution of detected events by forensic type</CardDescription>
            </CardHeader>
            <CardContent className="pt-4 pb-4">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={categoryData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis 
                    dataKey="name" 
                    stroke="var(--muted-foreground)" 
                    fontSize={10} 
                    tickLine={false}
                    axisLine={false}
                    interval={0}
                    tick={{ dy: 6 }}
                  />
                  <YAxis 
                    stroke="var(--muted-foreground)" 
                    fontSize={10} 
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: 'var(--card)', 
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                    }}
                    cursor={{fill: 'var(--secondary)', opacity: 0.5}}
                  />
                  <Bar dataKey="value" fill="var(--primary)" radius={[4, 4, 0, 0]} barSize={32} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Severity Pie */}
          <Card className="card-professional overflow-hidden py-0 gap-0">
            <CardHeader className="bg-secondary/30 border-b border-border/50 py-3">
              <CardTitle className="text-xs font-bold tracking-tight">Severity Profile</CardTitle>
              <CardDescription className="text-[11px]">Threat level distribution across current investigation</CardDescription>
            </CardHeader>
            <CardContent className="pt-4 pb-4">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={severityData}
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={72}
                    paddingAngle={6}
                    dataKey="value"
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {severityData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: 'var(--card)', 
                      border: '1px solid var(--border)',
                      borderRadius: '8px'
                    }}
                  />
                  <Legend 
                    verticalAlign="bottom" 
                    height={36} 
                    iconType="circle"
                    formatter={(value) => <span className="text-xs font-medium text-muted-foreground">{value}</span>}
                  />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        {/* MITRE Techniques */}
        <Card className="card-professional overflow-hidden py-0 gap-0">
          <CardHeader className="bg-secondary/30 border-b border-border/50 py-3">
            <CardTitle className="text-xs font-bold tracking-tight flex items-center gap-2">
              <Shield className="w-3.5 h-3.5 text-primary" />
              Detected MITRE ATT&CK Techniques
            </CardTitle>
            <CardDescription className="text-[11px]">Identified adversarial patterns and vectors</CardDescription>
          </CardHeader>
          <CardContent className="py-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {stats?.techniques_list.map((tech, idx) => (
                <div key={idx} className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border bg-secondary/20 hover:bg-secondary/40 transition-colors group">
                  <div className="w-1.5 h-1.5 rounded-full bg-primary group-hover:scale-125 transition-transform" />
                  <span className="text-[11px] font-semibold text-foreground/80">{tech}</span>
                </div>
              ))}
              {(!stats || stats.techniques_list.length === 0) && (
                <div className="col-span-full py-8 text-center text-muted-foreground text-sm italic">
                  No specific techniques identified in current stream.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  )
}
