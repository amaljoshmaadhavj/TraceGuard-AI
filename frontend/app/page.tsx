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
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
        {/* Hero Section */}
        <section className="text-center space-y-4 sm:space-y-5 mb-12 sm:mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-secondary text-secondary-foreground border border-border max-w-full overflow-hidden">
            <span className="relative flex h-1.5 w-1.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-primary"></span>
            </span>
            <span className="text-[10px] font-medium tracking-wide uppercase truncate">
              Next-Generation Digital Forensics
            </span>
          </div>
          
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-gradient max-w-3xl mx-auto leading-[1.2] lg:leading-[1.15]">
            Trust through clarity. <br className="hidden sm:block" />
            Digital Forensics for the AI Age.
          </h1>
          
          <p className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto leading-relaxed px-2">
            TraceGuard AI provides industry-leading forensic tools to detect, analyze, and verify digital content. Built for law enforcement, legal professionals, and security experts.
          </p>
          
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2 sm:pt-3 px-2">
            <Link href="/upload" className="w-full sm:w-auto">
              <Button size="default" className="h-10 sm:h-11 px-6 w-full text-sm font-semibold shadow-md shadow-primary/10 transition-transform active:scale-95">
                Start New Investigation
              </Button>
            </Link>
            <Link href="/dashboard" className="w-full sm:w-auto">
              <Button size="default" variant="outline" className="h-10 sm:h-11 px-6 w-full text-sm font-semibold border-border bg-background/50 backdrop-blur hover:bg-secondary">
                Explore Dashboard
              </Button>
            </Link>
          </div>
        </section>

        {/* Stats Section */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 mb-12 sm:mb-16">
          {[
            { label: 'Cases Analyzed', value: '15,234' },
            { label: 'Detection Accuracy', value: '99.8%' },
            { label: 'Average Response', value: '< 2.0s' },
          ].map((stat, i) => (
            <div key={i} className="p-4 sm:p-5 rounded-xl border border-border bg-card/50 backdrop-blur-sm text-center">
              <div className="text-2xl sm:text-3xl font-bold tracking-tight mb-1">{stat.value}</div>
              <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-widest">{stat.label}</div>
            </div>
          ))}
        </section>

        {/* Features Section */}
        <section className="space-y-8 sm:space-y-10 mb-12 sm:mb-16">
          <div className="text-center space-y-2 px-2">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">System Capabilities</h2>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-lg mx-auto">
              Professional-grade forensic modules designed for high-stakes digital investigations.
            </p>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {features.map((feature, index) => {
              const Icon = feature.icon
              return (
                <Card key={index} className="card-professional group">
                  <CardHeader className="p-5 pb-2">
                    <div className="w-10 h-10 rounded-lg bg-secondary flex items-center justify-center mb-3 group-hover:bg-primary group-hover:text-primary-foreground transition-colors duration-300">
                      <Icon className="w-5 h-5" />
                    </div>
                    <CardTitle className="text-base font-bold tracking-tight">{feature.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-5 pt-1">
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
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
          <div className="relative rounded-2xl overflow-hidden bg-primary text-primary-foreground p-6 sm:p-10 lg:p-12 text-center">
            <div className="absolute top-0 right-0 -mt-20 -mr-20 w-72 h-72 bg-white/10 rounded-full blur-3xl" />
            <div className="absolute bottom-0 left-0 -mb-20 -ml-20 w-72 h-72 bg-white/5 rounded-full blur-3xl" />
            
            <div className="relative z-10 space-y-4 sm:space-y-5">
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight">Ready to begin your investigation?</h2>
              <p className="text-primary-foreground/80 max-w-xl mx-auto text-sm sm:text-base leading-relaxed">
                Securely upload your evidence artifacts and let our forensic engine provide the clarity you need.
              </p>
              <Link href="/upload" className="block sm:inline-block pt-1">
                <Button size="default" variant="secondary" className="h-10 sm:h-11 px-6 sm:px-8 text-sm font-bold shadow-lg hover:bg-white hover:text-black transition-all w-full sm:w-auto">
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
