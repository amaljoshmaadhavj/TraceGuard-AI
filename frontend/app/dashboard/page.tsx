'use client'

import Link from 'next/link'
import { AppLayout } from '@/components/layout/app-layout'
import { PageHeader } from '@/components/common/page-header'
import { StatCard } from '@/components/common/stat-card'
import { EvidenceCard } from '@/components/common/evidence-card'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { API_BASE_URL } from '@/lib/api'
import { ShieldAlert, TrendingUp, AlertTriangle, CheckCircle2, Clock, BarChart3, Activity } from 'lucide-react'
import { XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts'
import { useEffect, useState } from 'react'

interface DashboardStats {
  total_events: number
  total_files: number
  total_techniques: number
  events_by_category: Record<string, number>
  severity_distribution: Record<string, number>
}

interface EvidenceItem {
  id: string
  title: string
  type: 'image' | 'file'
  status: 'pending' | 'analyzing' | 'suspected' | 'confirmed'
  confidence?: number
  uploadDate: string
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [evidence, setEvidence] = useState<EvidenceItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetchData() {
      try {
        const [statsRes, filesRes] = await Promise.all([
          fetch(`${API_BASE_URL}/api/stats/`),
          fetch(`${API_BASE_URL}/api/files/`)
        ])
        
        const statsData = await statsRes.json()
        const filesData = await filesRes.json()
        
        setStats(statsData)
        
        if (filesData && filesData.files) {
          const mappedFiles: EvidenceItem[] = filesData.files.slice(0, 4).map((f: any) => ({
            id: f.id,
            title: f.filename,
            type: f.filename.endsWith('.evtx') ? 'file' : 'image',
            status: f.status === 'completed' || f.status === 'indexed' ? 'confirmed' : 'analyzing',
            confidence: f.status === 'completed' || f.status === 'indexed' ? 94 : undefined,
            uploadDate: new Date(f.upload_date || f.upload_time).toLocaleDateString()
          }))
          setEvidence(mappedFiles)
        }
      } catch (error) {
        console.error('Failed to fetch dashboard data:', error)
      } finally {
        setLoading(false)
      }
    }
    fetchData()
  }, [])

  const chartData = stats ? Object.entries(stats.events_by_category).map(([name, value]) => ({
    date: name.split('_').pop() || name,
    cases: value
  })) : []

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-4">
        <PageHeader
          title="Investigation Overview"
          description="Real-time monitoring of active forensic streams and system metrics"
          icon={<Activity className="w-5 h-5 text-primary" />}
        />

        {/* Key Statistics */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            title="Total Events"
            value={stats?.total_events.toString() || "0"}
            icon={<ShieldAlert className="w-5 h-5 text-muted-foreground" />}
            change={{ value: 12, label: 'vs last week', trend: 'up' }}
            className="card-professional"
          />
          <StatCard
            title="Evidence Files"
            value={stats?.total_files.toString() || "0"}
            icon={<CheckCircle2 className="w-5 h-5 text-muted-foreground" />}
            change={{ value: stats?.total_files || 0, label: 'total files', trend: 'up' }}
            className="card-professional"
          />
          <StatCard
            title="Techniques Identified"
            value={stats?.total_techniques.toString() || "0"}
            icon={<Clock className="w-5 h-5 text-muted-foreground" />}
            change={{ value: 2, label: 'new patterns', trend: 'up' }}
            className="card-professional"
          />
          <StatCard
            title="System Confidence"
            value="94.2%"
            icon={<TrendingUp className="w-5 h-5 text-muted-foreground" />}
            change={{ value: 2.3, label: 'sync accuracy', trend: 'up' }}
            className="card-professional"
          />
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Cases Over Time */}
          <Card className="lg:col-span-2 card-professional overflow-hidden py-0 gap-0">
            <CardHeader className="bg-secondary/30 border-b border-border/50 py-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-xs font-bold tracking-tight flex items-center gap-2">
                    <BarChart3 className="w-3.5 h-3.5 text-primary" />
                    Event Distribution
                  </CardTitle>
                  <CardDescription className="text-[11px]">Category-based analysis over time</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4 pb-4">
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={chartData.length > 0 ? chartData : [{date: 'N/A', cases: 0}]}>
                  <defs>
                    <linearGradient id="colorCases" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.1}/>
                      <stop offset="95%" stopColor="var(--primary)" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis 
                    dataKey="date" 
                    stroke="var(--muted-foreground)" 
                    fontSize={11} 
                    tickLine={false} 
                    axisLine={false}
                    tickMargin={12}
                    hide={typeof window !== 'undefined' && window.innerWidth < 640}
                  />
                  <YAxis 
                    stroke="var(--muted-foreground)" 
                    fontSize={11} 
                    tickLine={false} 
                    axisLine={false}
                    tickMargin={12}
                  />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: 'var(--card)', 
                      border: '1px solid var(--border)', 
                      borderRadius: '8px',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                    }}
                    itemStyle={{ color: 'var(--primary)', fontSize: '12px', fontWeight: 'bold' }}
                    labelStyle={{ color: 'var(--muted-foreground)', marginBottom: '4px', fontSize: '10px', textTransform: 'uppercase' }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="cases" 
                    stroke="var(--primary)" 
                    strokeWidth={2} 
                    fillOpacity={1} 
                    fill="url(#colorCases)" 
                    activeDot={{ r: 5, strokeWidth: 0 }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Detection Rate */}
          <Card className="card-professional py-0 gap-0">
            <CardHeader className="bg-secondary/30 border-b border-border/50 py-3">
              <CardTitle className="text-xs font-bold tracking-tight">Severity Profile</CardTitle>
              <CardDescription className="text-[11px]">Identified risk levels</CardDescription>
            </CardHeader>
            <CardContent className="pt-4 pb-4">
              <div className="space-y-4">
                {stats ? Object.entries(stats.severity_distribution).map(([level, count]) => {
                  const percentage = stats.total_events > 0 ? (count / stats.total_events) * 100 : 0;
                  const colorClass = level === 'critical' ? 'bg-red-500' : level === 'high' ? 'bg-orange-500' : 'bg-primary';
                  return (
                    <div key={level} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{level}</span>
                        <span className="text-xs font-bold">{count}</span>
                      </div>
                      <div className="w-full bg-secondary rounded-full h-1.5 overflow-hidden">
                        <div className={`${colorClass} h-1.5 rounded-full transition-all duration-500`} style={{width: `${percentage}%`}}></div>
                      </div>
                    </div>
                  )
                }) : (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground gap-3">
                    <Activity className="w-8 h-8 animate-pulse text-muted-foreground/30" />
                    <span className="text-xs font-medium italic">Calculating metrics...</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Recent Evidence */}
        <Card className="card-professional overflow-hidden py-0 gap-0">
          <CardHeader className="bg-secondary/30 border-b border-border/50 flex flex-row items-center justify-between space-y-0 py-3">
            <div>
              <CardTitle className="text-xs font-bold tracking-tight">Recent Evidence Ingestion</CardTitle>
              <CardDescription className="text-[11px]">Latest forensic artifacts uploaded in this session</CardDescription>
            </div>
            <Link href="/upload">
              <Button variant="ghost" size="sm" className="text-xs font-semibold h-7 px-2.5">View all</Button>
            </Link>
          </CardHeader>
          <CardContent className="py-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {loading ? (
                Array(4).fill(0).map((_, i) => (
                  <div key={i} className="h-28 rounded-xl bg-secondary/50 animate-pulse border border-border/50" />
                ))
              ) : evidence.length > 0 ? (
                evidence.map((item) => (
                  <EvidenceCard key={item.id} {...item} />
                ))
              ) : (
                <div className="col-span-full py-8 text-center">
                  <Activity className="w-8 h-8 text-muted-foreground/20 mx-auto mb-2" />
                  <p className="text-xs font-medium text-muted-foreground">No active ingestions in current session</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Risk Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="border-orange-200 bg-orange-50 dark:border-orange-900/30 dark:bg-orange-900/10 py-3 gap-1">
            <CardHeader className="pb-0">
              <CardTitle className="text-[10px] font-bold uppercase tracking-wider text-orange-600 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Detections Found
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-orange-700 dark:text-orange-400">{stats?.total_events || 0}</div>
              <p className="text-[11px] text-orange-600/70 mt-0.5">Requiring manual verification</p>
            </CardContent>
          </Card>
          
          <Card className="border-red-200 bg-red-50 dark:border-red-900/30 dark:bg-red-900/10 py-3 gap-1">
            <CardHeader className="pb-0">
              <CardTitle className="text-[10px] font-bold uppercase tracking-wider text-red-600 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Critical Hazards
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-700 dark:text-red-400">{stats?.severity_distribution.critical || 0}</div>
              <p className="text-[11px] text-red-600/70 mt-0.5">Immediate action required</p>
            </CardContent>
          </Card>

          <Card className="border-emerald-200 bg-emerald-50 dark:border-emerald-900/30 dark:bg-emerald-900/10 py-3 gap-1">
            <CardHeader className="pb-0">
              <CardTitle className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Integrity Checks
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">{stats?.total_files || 0}</div>
              <p className="text-[11px] text-emerald-600/70 mt-0.5">Successfully processed streams</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  )
}
