'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ShieldAlert, BarChart3, Upload, Microscope, Clock, Settings, Home, Menu } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'

const navigationItems = [
  { href: '/', label: 'Overview', icon: Home },
  { href: '/dashboard', label: 'Monitor', icon: ShieldAlert },
  { href: '/upload', label: 'Evidence Ingestion', icon: Upload },
  { href: '/investigation', label: 'Analysis Lab', icon: Microscope },
  { href: '/timeline', label: 'Evidence Timeline', icon: Clock },
  { href: '/statistics', label: 'Forensic Metrics', icon: BarChart3 },
  { href: '/settings', label: 'System Settings', icon: Settings },
]

export function MobileNav() {
  const [isOpen, setIsOpen] = useState(false)
  const pathname = usePathname()

  return (
    <header className="fixed top-0 left-0 right-0 z-50 lg:hidden bg-background/80 backdrop-blur-md border-b border-border w-full">
      <div className="flex items-center justify-between h-16 px-4 max-w-full">
        <Link href="/" className="flex items-center gap-2 min-w-0 mr-4">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-primary-foreground" />
          </div>
          <span className="font-bold text-lg truncate">TraceGuard</span>
        </Link>

        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="hover:bg-muted rounded-lg">
              <Menu className="w-6 h-6" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[280px] p-0 border-r border-sidebar-border bg-sidebar">
            <SheetHeader className="p-6 text-left border-b border-sidebar-border">
              <Link href="/" onClick={() => setIsOpen(false)} className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-primary-foreground">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div>
                  <SheetTitle className="font-bold text-lg text-sidebar-foreground">TraceGuard</SheetTitle>
                  <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest leading-none mt-1">AI Forensics</p>
                </div>
              </Link>
            </SheetHeader>
            <nav className="p-4 space-y-1 mt-4">
              {navigationItems.map((item) => {
                const Icon = item.icon
                const isActive = pathname === item.href
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setIsOpen(false)}
                    className={cn(
                      'flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 group text-sm font-medium',
                      isActive
                        ? 'bg-secondary text-primary'
                        : 'text-muted-foreground hover:bg-secondary/50 hover:text-sidebar-foreground'
                    )}
                  >
                    <Icon className={cn("w-5 h-5 transition-colors", isActive ? "text-primary" : "text-muted-foreground group-hover:text-sidebar-foreground")} />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </nav>
            <div className="absolute bottom-4 left-4 right-4">
              <div className="p-4 rounded-xl bg-secondary/30 border border-sidebar-border/50">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">System Status</span>
                  <span className="flex h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></span>
                </div>
                <p className="text-xs font-bold text-sidebar-foreground">v1.0.0</p>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  )
}
