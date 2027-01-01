'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { AppLayout } from '@/components/layout/app-layout'
import { PageHeader } from '@/components/common/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Upload, CheckCircle2, AlertCircle, FileText, Info, Database, Loader2, ArrowRight } from 'lucide-react'
import { Progress } from '@/components/ui/progress'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { API_BASE_URL } from '@/lib/api'

interface UploadedFile {
  id: string
  name: string
  size: string
  type: string
  status: 'completed' | 'uploading' | 'pending'
  file: File
}

interface ProcessingStatus {
  is_running: boolean
  status: string
  stage: number
  stage_name: string
  progress: number
  message: string
  error?: string | null
  file_count: number
  vectordb_ready: boolean
}

export default function UploadPage() {
  const [files, setFiles] = useState<UploadedFile[]>([])
  const [dragActive, setDragActive] = useState(false)
  const [category, setCategory] = useState('execution')
  const [notes, setNotes] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadSuccess, setUploadSuccess] = useState(false)
  const [pipelineStatus, setPipelineStatus] = useState<ProcessingStatus | null>(null)
  const [startingPipeline, setStartingPipeline] = useState(false)
  const [pipelineError, setPipelineError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const fetchPipelineStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/processing/status`, { cache: 'no-store' })
      if (!res.ok) return
      const data: ProcessingStatus = await res.json()
      setPipelineStatus(data)
    } catch {
      // Ignore transient network errors while polling
    }
  }, [])

  useEffect(() => {
    fetchPipelineStatus()
  }, [fetchPipelineStatus])

  useEffect(() => {
    if (!pipelineStatus?.is_running && pipelineStatus?.status !== 'processing') return
    const timer = setInterval(fetchPipelineStatus, 1500)
    return () => clearInterval(timer)
  }, [pipelineStatus?.is_running, pipelineStatus?.status, fetchPipelineStatus])

  const handleBuildVectorDb = async () => {
    setStartingPipeline(true)
    setPipelineError(null)
    try {
      const res = await fetch(`${API_BASE_URL}/api/processing/run`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || 'Failed to start vector DB build')
      }
      await fetchPipelineStatus()
    } catch (err) {
      setPipelineError(err instanceof Error ? err.message : 'Failed to start pipeline')
    } finally {
      setStartingPipeline(false)
    }
  }

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true)
    } else if (e.type === 'dragleave') {
      setDragActive(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)

    const droppedFiles = Array.from(e.dataTransfer.files)
    addFiles(droppedFiles)
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selectedFiles = Array.from(e.target.files)
      addFiles(selectedFiles)
    }
  }

  const addFiles = (newFiles: File[]) => {
    const newUploadedFiles = newFiles.map((file) => ({
      id: `file-${Date.now()}-${Math.random()}`,
      name: file.name,
      size: `${(file.size / 1024 / 1024).toFixed(2)} MB`,
      type: getFileType(file.name),
      status: 'completed' as const,
      file: file,
    }))
    setFiles((prev) => [...prev, ...newUploadedFiles])
    setUploadError(null)
    setUploadSuccess(false)
  }

  const getFileType = (filename: string): string => {
    if (filename.endsWith('.evtx')) return 'Windows Event Log'
    if (filename.endsWith('.pcap')) return 'Network Capture'
    return 'Forensic Evidence'
  }

  const handleSelectFilesClick = () => {
    fileInputRef.current?.click()
  }

  const getFileIcon = (type: string) => {
    return <FileText className="w-5 h-5 text-primary" />
  }

  const handleStartAnalysis = async () => {
    if (files.length === 0) {
      setUploadError('Please select files to upload')
      return
    }

    setUploading(true)
    setUploadError(null)
    setUploadSuccess(false)

    try {
      for (const uploadedFile of files) {
        const formData = new FormData()
        formData.append('file', uploadedFile.file)
        formData.append('category', category)
        formData.append('notes', notes)

        const response = await fetch(`${API_BASE_URL}/api/files/upload`, {
          method: 'POST',
          body: formData,
        })

        if (!response.ok) {
          throw new Error(`Failed to upload ${uploadedFile.name}: ${response.statusText}`)
        }
      }

      setUploadSuccess(true)
      setFiles([])
      setNotes('')
      await fetchPipelineStatus()
      
      setTimeout(() => {
        setUploadSuccess(false)
      }, 5000)

    } catch (error) {
      console.error('Upload error:', error)
      setUploadError(
        error instanceof Error 
          ? error.message 
          : 'Failed to upload files. Please try again.'
      )
    } finally {
      setUploading(false)
    }
  }

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-4">
        <PageHeader
          title="Evidence Ingestion"
          description="Upload digital artifacts for forensic analysis and pattern recognition"
          icon={<Upload className="w-5 h-5 text-primary" />}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Upload Area */}
          <Card className="lg:col-span-2 card-professional overflow-hidden py-0 gap-0">
            <CardHeader className="bg-secondary/30 border-b border-border/50 py-3">
              <CardTitle className="text-xs font-bold tracking-tight">File Ingestion</CardTitle>
              <CardDescription className="text-[11px]">Drag artifacts or click to browse</CardDescription>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                className={`relative border-2 border-dashed rounded-xl p-8 text-center transition-all duration-200 ${
                  dragActive
                    ? 'border-primary bg-primary/5 scale-[1.01]'
                    : 'border-border bg-secondary/20 hover:border-primary/50'
                }`}
              >
                <div className="w-12 h-12 rounded-full bg-background border border-border flex items-center justify-center mx-auto mb-4 shadow-sm">
                  <Upload className="w-5 h-5 text-muted-foreground" />
                </div>
                <h3 className="text-sm font-bold mb-1">Drop forensic artifacts here</h3>
                <p className="text-xs text-muted-foreground mb-5 max-w-xs mx-auto">
                  Supports system event logs, network captures, and digital evidence files.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  onChange={handleChange}
                  className="hidden"
                  id="file-input"
                  accept=".evtx,.pcap"
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 px-5 text-xs font-semibold"
                  onClick={handleSelectFilesClick}
                >
                  Select Artifacts
                </Button>
              </div>

              {/* Uploaded Files List */}
              {files.length > 0 && (
                <div className="space-y-4 pt-4 border-t border-border">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Queued Artifacts ({files.length})</h4>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-2">
                    {files.map((file) => (
                      <div
                        key={file.id}
                        className="flex items-center gap-3 p-4 rounded-xl bg-card border border-border shadow-sm group hover:border-primary/50 transition-colors"
                      >
                        <div className="w-10 h-10 rounded-lg bg-secondary flex items-center justify-center text-muted-foreground group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold truncate leading-tight">{file.name}</p>
                          <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest mt-1">{file.size}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Options Panel */}
          <div className="space-y-4">
            <Card className="card-professional overflow-hidden py-0 gap-0">
              <CardHeader className="bg-secondary/30 border-b border-border/50 py-3">
                <CardTitle className="text-xs font-bold tracking-tight">Analysis Configuration</CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="category" className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Forensic Category</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger id="category" className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="execution">Execution Analysis</SelectItem>
                      <SelectItem value="credential_access">Credential Access</SelectItem>
                      <SelectItem value="lateral_movement">Lateral Movement</SelectItem>
                      <SelectItem value="network_logs">Network Forensic Logs</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {files.length > 0 && (
                  <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 dark:bg-blue-950/20 dark:border-blue-900/30 flex gap-2">
                    <Info className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-blue-700 dark:text-blue-400">Category applies to all files</p>
                      <p className="text-xs text-blue-600 dark:text-blue-300 mt-1">All {files.length} file(s) will be uploaded to <span className="font-bold capitalize">{category.replace('_', ' ')}</span>.</p>
                      <p className="text-xs text-blue-600 dark:text-blue-300 mt-1">To upload files to different categories, upload in separate batches.</p>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="notes" className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Investigation Notes</Label>
                  <Textarea
                    id="notes"
                    placeholder="Provide context for the forensic engine..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="resize-none h-24 text-xs"
                  />
                </div>

                {uploadError && (
                  <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 dark:bg-rose-950/20 dark:border-rose-900/30 flex gap-3">
                    <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
                    <p className="text-xs font-medium text-rose-700 dark:text-rose-400">{uploadError}</p>
                  </div>
                )}

                {uploadSuccess && (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900/30 flex gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Files uploaded. Click &quot;Build Vector DB&quot; below to parse, embed, and index them.
                    </p>
                  </div>
                )}

                <Button
                  className="w-full h-9 text-xs font-bold shadow-md shadow-primary/10"
                  disabled={files.length === 0 || uploading}
                  onClick={handleStartAnalysis}
                >
                  {uploading ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Uploading...
                    </span>
                  ) : 'Upload Evidence'}
                </Button>

                <Button
                  variant="ghost"
                  className="w-full text-xs font-bold text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    setFiles([])
                    setNotes('')
                  }}
                >
                  Clear Queue
                </Button>
              </CardContent>
            </Card>

            <Card className="card-professional overflow-hidden py-0 gap-0">
              <CardHeader className="bg-secondary/30 border-b border-border/50 py-3">
                <CardTitle className="text-xs font-bold tracking-tight flex items-center gap-2">
                  <Database className="w-3.5 h-3.5 text-primary" />
                  Parse, Embed &amp; Index
                </CardTitle>
                <CardDescription className="text-[11px]">
                  {pipelineStatus ? `${pipelineStatus.file_count} file(s) staged in data/` : 'Checking pipeline status...'}
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <span>{pipelineStatus?.stage_name || 'Pending'}</span>
                    <span>{pipelineStatus?.progress ?? 0}%</span>
                  </div>
                  <Progress value={pipelineStatus?.progress ?? 0} className="h-2" />
                </div>

                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {pipelineStatus?.message || 'Upload .evtx files first, then build the vector database.'}
                </p>

                {(pipelineError || pipelineStatus?.error) && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 dark:bg-rose-950/20 dark:border-rose-900/30 flex gap-2">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                    <p className="text-[11px] text-rose-700 dark:text-rose-400">{pipelineError || pipelineStatus?.error}</p>
                  </div>
                )}

                <Button
                  className="w-full h-9 text-xs font-bold"
                  variant={pipelineStatus?.vectordb_ready ? 'outline' : 'default'}
                  disabled={
                    startingPipeline ||
                    pipelineStatus?.is_running ||
                    !pipelineStatus ||
                    pipelineStatus.file_count === 0
                  }
                  onClick={handleBuildVectorDb}
                >
                  {startingPipeline || pipelineStatus?.is_running ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Building Index...
                    </span>
                  ) : pipelineStatus?.vectordb_ready ? (
                    'Rebuild Vector DB'
                  ) : (
                    'Build Vector DB'
                  )}
                </Button>

                {pipelineStatus?.vectordb_ready && !pipelineStatus?.is_running && (
                  <Link href="/investigation" className="block">
                    <Button variant="secondary" className="w-full h-8 text-xs font-semibold gap-1.5">
                      Go to Analysis Lab
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                )}
              </CardContent>
            </Card>

            <Card className="bg-secondary/20 border-border/50">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                  <Info className="w-3.5 h-3.5" />
                  Guidelines
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3 text-[11px] font-medium text-muted-foreground leading-relaxed">
                  <li className="flex gap-2">
                    <span className="text-primary">•</span>
                    <span>Upload .evtx files for system execution artifacts.</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-primary">•</span>
                    <span>Use .pcap for deep-packet network forensics.</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-primary">•</span>
                    <span>Detailed notes improve pattern recognition accuracy.</span>
                  </li>
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  )
}
