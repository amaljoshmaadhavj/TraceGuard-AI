'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ShieldAlert, BarChart3, Upload, Microscope, Clock, Settings, Home, Activity } from 'lucide-react'
import { cn } from '@/lib/utils'

const navigationItems = [
  { href: '/', label: 'Overview', icon: Home },
  { href: '/dashboard', label: 'Monitor', icon: Activity },
  { href: '/upload', label: 'Evidence Ingestion', icon: Upload },
  { href: '/investigation', label: 'Analysis Lab', icon: Microscope },
  { href: '/timeline', label: 'Evidence Timeline', icon: Clock },
  { href: '/statistics', label: 'Forensic Metrics', icon: BarChart3 },
  { href: '/settings', label: 'System Settings', icon: Settings },
]

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="hidden lg:flex flex-col w-56 bg-sidebar border-r border-sidebar-border h-screen fixed left-0 top-0 z-40 transition-colors duration-200">
      {/* Logo */}
      <div className="p-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center text-primary-foreground shadow-sm">
            <ShieldAlert className="w-4.5 h-4.5" />
          </div>
          <div className="overflow-hidden">
            <h1 className="font-bold text-base tracking-tight text-sidebar-foreground leading-none">TraceGuard</h1>
            <p className="text-[9px] font-medium text-muted-foreground uppercase tracking-widest mt-0.5">AI Forensics</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
        {navigationItems.map((item) => {
          const Icon = item.icon
          const isActive = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              className={cn(
                'flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-all duration-150 group text-[13px] font-medium',
                isActive
                  ? 'bg-secondary text-primary'
                  : 'text-muted-foreground hover:bg-secondary/50 hover:text-sidebar-foreground'
              )}
            >
              <Icon className={cn("w-4 h-4 shrink-0 transition-colors", isActive ? "text-primary" : "text-muted-foreground group-hover:text-sidebar-foreground")} />
              <span className="truncate">{item.label}</span>
            </Link>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-sidebar-border">
        <div className="p-3 rounded-lg bg-secondary/30 border border-sidebar-border/50">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[9px] font-semibold text-muted-foreground uppercase tracking-wider">System Status</span>
            <span className="flex h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></span>
          </div>
          <p className="text-[11px] font-bold text-sidebar-foreground">v2.4.0 Stable</p>
          <p className="text-[9px] text-muted-foreground mt-0.5">Verified Deployment</p>
        </div>
      </div>
    </aside>
  )
}
