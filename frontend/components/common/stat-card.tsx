import { ReactNode } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ArrowUp, ArrowDown } from 'lucide-react'
import { cn } from '@/lib/utils'

interface StatCardProps {
  title: string
  value: string | number
  icon?: ReactNode
  change?: {
    value: number
    label: string
    trend: 'up' | 'down'
  }
  className?: string
}

export function StatCard({
  title,
  value,
  icon,
  change,
  className,
}: StatCardProps) {
  return (
    <Card className={cn('card-professional', className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
        <CardTitle className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          {title}
        </CardTitle>
        {icon && <div className="text-muted-foreground/60">{icon}</div>}
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold tracking-tight">{value}</div>
        {change && (
          <div
            className={cn(
              'flex items-center gap-1 text-[10px] font-semibold mt-2 px-2 py-0.5 rounded-full w-fit',
              change.trend === 'up'
                ? 'text-emerald-700 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/30'
                : 'text-rose-700 bg-rose-50 dark:text-rose-400 dark:bg-rose-950/30'
            )}
          >
            {change.trend === 'up' ? (
              <ArrowUp className="w-2.5 h-2.5" />
            ) : (
              <ArrowDown className="w-2.5 h-2.5" />
            )}
            <span>{change.value}% {change.label}</span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
