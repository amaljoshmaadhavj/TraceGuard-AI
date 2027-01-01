import Link from 'next/link'
import { AppLayout } from '@/components/layout/app-layout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ShieldAlert, Zap, BarChart3, Lock, CheckCircle2, Search } from 'lucide-react'

const features = [
  {
    icon: Search,
    title: 'Advanced AI Detection',
    description: 'Pinpoint AI-generated content and manipulations with research-grade forensic algorithms.',
  },
  {
    icon: Zap,
    title: 'High-Speed Analysis',
    description: 'Rapid forensic processing of digital evidence, minimizing investigation lead times.',
  },
  {
    icon: BarChart3,
    title: 'Comprehensive Reporting',
    description: 'Generate detailed, court-ready forensic reports with full chain-of-custody documentation.',
  },
  {
    icon: Lock,
    title: 'Enterprise Security',
    description: 'Bank-grade security protocols ensuring your investigation data remains confidential and secure.',
  },
]

export default function Home() {
  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        {/* Hero Section */}
        <section className="text-center space-y-3 sm:space-y-4 mb-8 sm:mb-10">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-secondary text-secondary-foreground border border-border max-w-full overflow-hidden">
            <span className="relative flex h-1.5 w-1.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-primary"></span>
            </span>
            <span className="text-[9px] font-medium tracking-wide uppercase truncate">
              Next-Generation Digital Forensics
            </span>
          </div>
          
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-gradient max-w-2xl mx-auto leading-[1.2]">
            Trust through clarity. <br className="hidden sm:block" />
            Digital Forensics for the AI Age.
          </h1>
          
          <p className="text-xs sm:text-sm text-muted-foreground max-w-lg mx-auto leading-relaxed px-2">
            TraceGuard AI provides industry-leading forensic tools to detect, analyze, and verify digital content. Built for law enforcement, legal professionals, and security experts.
          </p>
          
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1.5 sm:pt-2 px-2">
            <Link href="/upload" className="w-full sm:w-auto">
              <Button size="sm" className="h-9 px-5 w-full text-xs sm:text-sm font-semibold shadow-sm shadow-primary/10 transition-transform active:scale-95">
                Start New Investigation
              </Button>
            </Link>
            <Link href="/dashboard" className="w-full sm:w-auto">
              <Button size="sm" variant="outline" className="h-9 px-5 w-full text-xs sm:text-sm font-semibold border-border bg-background/50 backdrop-blur hover:bg-secondary">
                Explore Dashboard
              </Button>
            </Link>
          </div>
        </section>

        {/* Stats Section */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 mb-8 sm:mb-10">
          {[
            { label: 'Cases Analyzed', value: '15,234' },
            { label: 'Detection Accuracy', value: '99.8%' },
            { label: 'Average Response', value: '< 2.0s' },
          ].map((stat, i) => (
            <div key={i} className="p-3.5 sm:p-4 rounded-xl border border-border bg-card/50 backdrop-blur-sm text-center">
              <div className="text-xl sm:text-2xl font-bold tracking-tight mb-0.5">{stat.value}</div>
              <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest">{stat.label}</div>
            </div>
          ))}
        </section>

        {/* Features Section */}
        <section className="space-y-5 sm:space-y-6 mb-8 sm:mb-10">
          <div className="text-center space-y-1 px-2">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight">System Capabilities</h2>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Professional-grade forensic modules designed for high-stakes digital investigations.
            </p>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {features.map((feature, index) => {
              const Icon = feature.icon
              return (
                <Card key={index} className="card-professional group gap-2 py-3">
                  <CardHeader className="px-4 pb-0">
                    <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center mb-2 group-hover:bg-primary group-hover:text-primary-foreground transition-colors duration-300">
                      <Icon className="w-4 h-4" />
                    </div>
                    <CardTitle className="text-sm font-bold tracking-tight">{feature.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="px-4">
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {feature.description}
                    </p>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </section>

        {/* CTA Section */}
        <section>
          <div className="relative rounded-xl overflow-hidden bg-primary text-primary-foreground p-5 sm:p-8 text-center">
            <div className="absolute top-0 right-0 -mt-20 -mr-20 w-64 h-64 bg-white/10 rounded-full blur-3xl" />
            <div className="absolute bottom-0 left-0 -mb-20 -ml-20 w-64 h-64 bg-white/5 rounded-full blur-3xl" />
            
            <div className="relative z-10 space-y-3 sm:space-y-4">
              <h2 className="text-lg sm:text-xl lg:text-2xl font-bold tracking-tight">Ready to begin your investigation?</h2>
              <p className="text-primary-foreground/80 max-w-lg mx-auto text-xs sm:text-sm leading-relaxed">
                Securely upload your evidence artifacts and let our forensic engine provide the clarity you need.
              </p>
              <Link href="/upload" className="block sm:inline-block pt-0.5">
                <Button size="sm" variant="secondary" className="h-9 px-6 text-xs sm:text-sm font-bold shadow-md hover:bg-white hover:text-black transition-all w-full sm:w-auto">
                   Get Started Now
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </div>
    </AppLayout>
  )
}
