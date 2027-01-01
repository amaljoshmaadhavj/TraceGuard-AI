'use client'

import { useState, useRef, useEffect } from 'react'
import { AppLayout } from '@/components/layout/app-layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Microscope, Send, Loader, AlertCircle, FileText, Activity, MessageSquare, Database, Upload, ShieldCheck, ShieldAlert } from 'lucide-react'
import { TimelineView } from '@/components/timeline-view'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import Link from 'next/link'
import { API_BASE_URL } from '@/lib/api'

interface Message {
  id: string
  type: 'user' | 'ai'
  content: string
  timestamp: Date
  isTimeline?: boolean
  abstained?: boolean
  abstentionReason?: string | null
  grounded?: boolean
  groundingScore?: number
  verificationWarnings?: string[]
  timelineData?: {
    events: any[]
    summary: string
    dateRange: { start: string; end: string }
    confidence: number
    query: string
  }
}

interface UploadedFile {
  id: string
  filename: string
  category: string
  file_type: string
  size: number
  upload_date: string
  status: string
  analysis_type?: string
  notes?: string
}

const QUICK_PROMPTS = [
  'Summarize the attack timeline',
  'Suspicious patterns',
  'Credential access',
  'MITRE ATT&CK',
]

function renderInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-background/80 border border-border/60 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    return <span key={idx}>{part}</span>
  })
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split('\n')
  const blocks: React.ReactNode[] = []
  let listItems: { text: string; ordered: boolean }[] = []

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return
    const ordered = listItems[0].ordered
    const Tag = ordered ? 'ol' : 'ul'
    blocks.push(
      <Tag
        key={`${keyPrefix}-list-${blocks.length}`}
        className={
          ordered
            ? 'list-decimal pl-5 space-y-1 text-xs sm:text-[13px] leading-relaxed'
            : 'list-disc pl-5 space-y-1 text-xs sm:text-[13px] leading-relaxed'
        }
      >
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item.text)}</li>
        ))}
      </Tag>
    )
    listItems = []
  }

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim()
    if (!line) {
      flushList(`empty-${idx}`)
      return
    }
    const bulletMatch = line.match(/^[-*•]\s+(.*)$/)
    const orderedMatch = line.match(/^\d+\.\s+(.*)$/)
    if (bulletMatch) {
      listItems.push({ text: bulletMatch[1], ordered: false })
      return
    }
    if (orderedMatch) {
      listItems.push({ text: orderedMatch[1], ordered: true })
      return
    }
    flushList(`line-${idx}`)

    if (line.startsWith('**') && line.endsWith('**') && line.indexOf('**', 2) === line.length - 2) {
      blocks.push(
        <h4
          key={`h-${idx}`}
          className="text-xs font-bold uppercase tracking-wider text-foreground pt-2 first:pt-0"
        >
          {line.slice(2, -2)}
        </h4>
      )
      return
    }

    blocks.push(
      <p key={`p-${idx}`} className="text-xs sm:text-[13px] leading-relaxed text-foreground/90">
        {renderInline(line)}
      </p>
    )
  })
  flushList('end')

  return <div className="space-y-1.5">{blocks}</div>
}

function ArtifactsList({
  files,
  loading,
}: {
  files: UploadedFile[]
  loading: boolean
}) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-10 gap-2">
        <Activity className="w-4 h-4 animate-spin text-muted-foreground/40" />
        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/50">
          Syncing...
        </span>
      </div>
    )
  }

  if (files.length === 0) {
    return (
      <div className="text-center py-8 px-3 m-2 border border-dashed border-border rounded-lg bg-secondary/20">
        <FileText className="w-5 h-5 text-muted-foreground/40 mx-auto mb-2" />
        <p className="text-[10px] font-semibold text-muted-foreground/70 uppercase tracking-wider mb-2.5">
          No artifacts found
        </p>
        <Link href="/upload">
          <Button size="sm" variant="outline" className="h-7 px-3 text-[10px] font-semibold uppercase tracking-wider">
            Ingest Data
          </Button>
        </Link>
      </div>
    )
  }

  return (
    <div className="divide-y divide-border/50">
      {files.map((file, idx) => (
        <div
          key={`${file.category}/${file.id}-${idx}`}
          title={file.filename}
          className="flex items-center gap-2.5 px-3 py-2.5 hover:bg-secondary/40 transition-colors group"
        >
          <div className="w-7 h-7 rounded-md bg-secondary flex items-center justify-center text-muted-foreground group-hover:bg-primary group-hover:text-primary-foreground transition-colors shrink-0">
            <FileText className="w-3.5 h-3.5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-semibold truncate leading-tight text-foreground">
              {file.filename}
            </p>
            <p className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider mt-0.5 truncate">
              {file.category.replace(/_/g, ' ')}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}

export default function InvestigationPage() {
  const [messages, setMessages] = useState<Message[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([])
  const [filesLoading, setFilesLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const queryInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loadUploadedFiles()
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  const loadUploadedFiles = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/files/?include_existing=true`, { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load files')
      const data = await response.json()
      setUploadedFiles(data.files || [])
      setError(null)
    } catch (err) {
      console.error('Error loading files:', err)
      setError('Could not load uploaded files')
      setUploadedFiles([])
    } finally {
      setFilesLoading(false)
    }
  }

  const handleSubmitQuery = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = query.trim()
    if (!trimmed || loading) return

    const userMessage: Message = {
      id: `msg-${Date.now()}`,
      type: 'user',
      content: trimmed,
      timestamp: new Date(),
    }
    setMessages((prev) => [...prev, userMessage])
    setQuery('')
    setLoading(true)
    setError(null)

    try {
      const response = await fetch(`${API_BASE_URL}/api/query/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: trimmed, top_k: 5 }),
      })

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}))
        throw new Error(errBody.detail || `Server error: ${response.statusText}`)
      }

      const data = await response.json()

      if (data.is_timeline && data.events) {
        const timelineMessage: Message = {
          id: `msg-${Date.now()}-timeline`,
          type: 'ai',
          content: 'Timeline Analysis',
          timestamp: new Date(),
          isTimeline: true,
          abstained: Boolean(data.abstained),
          abstentionReason: data.abstention_reason || null,
          grounded: data.grounded,
          groundingScore: data.grounding_score,
          verificationWarnings: data.verification_warnings || [],
          timelineData: {
            events: data.events,
            summary: data.summary || '',
            dateRange: data.date_range || { start: '', end: '' },
            confidence: data.confidence || 0,
            query: data.query,
          },
        }
        setMessages((prev) => [...prev, timelineMessage])
      } else {
        const aiMessage: Message = {
          id: `msg-${Date.now()}-ai`,
          type: 'ai',
          content: data.response || 'Analysis complete. No specific patterns identified in current slice.',
          timestamp: new Date(),
          abstained: Boolean(data.abstained),
          abstentionReason: data.abstention_reason || null,
          grounded: data.grounded,
          groundingScore: data.grounding_score,
          verificationWarnings: data.verification_warnings || [],
        }
        setMessages((prev) => [...prev, aiMessage])
      }
    } catch (err) {
      console.error('Query error:', err)
      const errorMessage: Message = {
        id: `msg-${Date.now()}-error`,
        type: 'ai',
        content: `Error: ${err instanceof Error ? err.message : 'System communication failed.'}`,
        timestamp: new Date(),
      }
      setMessages((prev) => [...prev, errorMessage])
    } finally {
      setLoading(false)
    }
  }

  return (
    <AppLayout>
      <div className="w-full h-[calc(100dvh-4rem)] lg:h-dvh flex flex-col overflow-hidden bg-background">
        {/* Top Bar */}
        <header className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-border bg-card/60 backdrop-blur-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Microscope className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight leading-tight truncate">
                Analysis Lab
              </h1>
              <p className="text-[11px] text-muted-foreground truncate">
                Interactive investigation of forensic artifacts using AI-powered pattern recognition
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="lg:hidden h-8 w-8">
                  <Database className="w-4 h-4 text-primary" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[260px] bg-background border-l border-sidebar-border p-0 flex flex-col">
                <SheetHeader className="px-4 py-3 border-b border-sidebar-border bg-secondary/20">
                  <SheetTitle className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-2">
                    <Database className="w-3.5 h-3.5 text-primary" />
                    Ingested Artifacts ({uploadedFiles.length})
                  </SheetTitle>
                </SheetHeader>
                <div className="flex-1 overflow-y-auto scrollbar-thin">
                  <ArtifactsList files={uploadedFiles} loading={filesLoading} />
                </div>
              </SheetContent>
            </Sheet>

            <Link href="/upload">
              <Button size="sm" className="h-8 px-3 text-xs font-semibold gap-1.5 shadow-sm">
                <Upload className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Upload New Evidence</span>
                <span className="sm:hidden">Upload</span>
              </Button>
            </Link>
          </div>
        </header>

        {/* Full-Width Split Workspace */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Artifacts Sidebar (Desktop) */}
          <aside className="hidden lg:flex flex-col w-60 xl:w-64 shrink-0 border-r border-border bg-card/30 min-h-0">
            <div className="shrink-0 flex items-center justify-between px-3.5 py-2.5 border-b border-border/70 bg-secondary/20">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Ingested Artifacts
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-secondary text-foreground">
                {uploadedFiles.length}
              </span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin">
              <ArtifactsList files={uploadedFiles} loading={filesLoading} />
            </div>
          </aside>

          {/* Right Chat Workspace */}
          <section className="flex-1 min-w-0 flex flex-col min-h-0 bg-background">
            <div className="shrink-0 flex items-center gap-2 px-4 sm:px-5 py-2.5 border-b border-border/70 bg-secondary/20">
              <MessageSquare className="w-3.5 h-3.5 text-primary" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Interactive Investigation Hub
              </span>
            </div>

            {/* Scrollable Messages */}
            <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin px-4 sm:px-6 py-4">
              <div className="max-w-4xl mx-auto h-full flex flex-col">
                {messages.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center max-w-xs mx-auto space-y-3 opacity-60">
                    <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center">
                      <Microscope className="w-6 h-6 text-muted-foreground" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-widest mb-1">
                        Awaiting Inquiry
                      </h3>
                      <p className="text-[11px] font-medium leading-relaxed text-muted-foreground">
                        Pose a question about your forensic dataset to initialize analysis.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 pb-2">
                    {messages.map((msg) => (
                      <div key={msg.id} className={`flex gap-3 ${msg.type === 'user' ? 'justify-end' : 'justify-start'}`}>
                        {msg.type === 'user' ? (
                          <div className="max-w-[80%] px-4 py-2.5 rounded-xl bg-primary text-primary-foreground shadow-sm">
                            <p className="text-xs sm:text-sm font-medium leading-relaxed">{msg.content}</p>
                            <p className="text-[9px] mt-1 font-bold uppercase tracking-widest opacity-60">
                              {msg.timestamp.toLocaleTimeString()}
                            </p>
                          </div>
                        ) : msg.isTimeline && msg.timelineData ? (
                          <div className="w-full space-y-2">
                            {msg.verificationWarnings && msg.verificationWarnings.length > 0 && (
                              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 dark:bg-amber-950/20 dark:border-amber-900/30 space-y-1">
                                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                  Verification Warning
                                </div>
                                <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                                  {msg.verificationWarnings.map((w, i) => (
                                    <li key={i}>{w}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            <TimelineView
                              events={msg.timelineData.events}
                              summary={msg.timelineData.summary}
                              dateRange={msg.timelineData.dateRange}
                              confidence={msg.timelineData.confidence}
                              query={msg.timelineData.query}
                            />
                          </div>
                        ) : (
                          <div className="max-w-[88%] px-4 py-3 rounded-xl bg-secondary/50 border border-border shadow-sm space-y-2">
                            {msg.abstained ? (
                              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-950/30 dark:border-amber-900/40 dark:text-amber-400 text-[9px] font-bold uppercase tracking-wider">
                                <ShieldAlert className="w-3 h-3" />
                                Abstained{(msg.abstentionReason ? ` · ${msg.abstentionReason.replace(/_/g, ' ')}` : '')}
                              </div>
                            ) : msg.grounded === true ? (
                              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-900/40 dark:text-emerald-400 text-[9px] font-bold uppercase tracking-wider">
                                <ShieldCheck className="w-3 h-3" />
                                Grounded in Evidence
                              </div>
                            ) : msg.grounded === false ? (
                              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-950/30 dark:border-amber-900/40 dark:text-amber-400 text-[9px] font-bold uppercase tracking-wider">
                                <ShieldAlert className="w-3 h-3" />
                                Needs Verification
                              </div>
                            ) : null}

                            <FormattedMessage content={msg.content} />

                            {msg.verificationWarnings && msg.verificationWarnings.length > 0 && (
                              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 dark:bg-amber-950/20 dark:border-amber-900/30 space-y-1">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                  Verification Warnings
                                </p>
                                <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                                  {msg.verificationWarnings.map((w, i) => (
                                    <li key={i}>{w}</li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
                              {msg.timestamp.toLocaleTimeString()}
                            </p>
                          </div>
                        )}
                      </div>
                    ))}

                    {loading && (
                      <div className="flex justify-start">
                        <div className="bg-secondary/50 border border-border px-4 py-2.5 rounded-xl flex items-center gap-2.5">
                          <Loader className="w-3.5 h-3.5 animate-spin text-primary" />
                          <span className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                            Analyzing Pattern...
                          </span>
                        </div>
                      </div>
                    )}

                    {error && (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 dark:bg-rose-950/20 dark:border-rose-900/30 flex gap-2.5 max-w-md">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <p className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                          {error}
                        </p>
                      </div>
                    )}

                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>
            </div>

            {/* Pinned Bottom Composer */}
            <div className="shrink-0 border-t border-border bg-card/50 backdrop-blur-sm px-4 sm:px-6 py-3">
              <div className="max-w-4xl mx-auto">
                <form onSubmit={handleSubmitQuery} className="flex gap-2">
                  <Input
                    ref={queryInputRef}
                    placeholder="Pose a forensic inquiry..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    disabled={loading}
                    className="flex-1 h-9 px-3.5 text-xs sm:text-sm bg-background border-border focus-visible:ring-primary/20 rounded-lg font-medium"
                  />
                  <Button
                    type="submit"
                    disabled={loading || !query.trim()}
                    className="h-9 w-9 rounded-lg p-0 flex items-center justify-center shrink-0 transition-all active:scale-95"
                  >
                    {loading ? (
                      <Loader className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </Button>
                </form>
                <div className="flex items-center gap-2 mt-2 overflow-x-auto no-scrollbar">
                  {QUICK_PROMPTS.map((tip) => (
                    <button
                      key={tip}
                      type="button"
                      onClick={() => setQuery(tip)}
                      disabled={loading}
                      className="whitespace-nowrap text-[10px] font-semibold px-2 py-0.5 rounded-md border border-border/70 bg-background text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors"
                    >
                      {tip}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </AppLayout>
  )
}
