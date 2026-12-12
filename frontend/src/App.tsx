import {
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000").replace(
  /\/+$/,
  "",
);
const MAX_FILES_PER_UPLOAD = Number(import.meta.env.VITE_MAX_FILES_PER_UPLOAD ?? 10);

type IconName =
  | "sparkles"
  | "upload"
  | "file"
  | "send"
  | "plus"
  | "close"
  | "check"
  | "clock"
  | "book"
  | "arrow"
  | "external";

type SourceDocument = {
  content: string;
  metadata: Record<string, unknown>;
};

type QueryResponse = {
  question: string;
  answer: string;
  source: SourceDocument[] | null;
  processing_time_ms: number;
};

type IngestionStatus = {
  workflow_id: string;
  status: string;
  files_total: number;
  files_completed: number;
  current_filename: string | null;
  progress_error?: string | null;
  pollError?: string;
  file_results: Array<{
    filename?: string;
    total_chunks_indexed?: number;
  }>;
};

type LibraryFile = {
  id: string;
  name: string;
  status: "indexed" | "processing" | "failed";
  chunks?: number;
  workflowId?: string;
  uploadedAt: number;
};

type ChatMessage = {
  id: string;
  role: "assistant" | "user";
  text: string;
  sources?: SourceDocument[];
  processingTimeMs?: number;
};

type ApiErrorPayload = {
  detail?: string | Array<{ msg?: string }>;
  message?: string;
};

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    sparkles: (
      <>
        <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />
        <path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14ZM5 3l.7 1.3L7 5l-1.3.7L5 7l-.7-1.3L3 5l1.3-.7L5 3Z" />
      </>
    ),
    upload: (
      <>
        <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" />
        <path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
      </>
    ),
    file: (
      <>
        <path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10Z" />
        <path d="M13 3v7h7M8 14h8m-8 4h8" />
      </>
    ),
    send: (
      <>
        <path d="m22 2-7 20-4-9-9-4Z" />
        <path d="M22 2 11 13" />
      </>
    ),
    plus: <path d="M12 5v14m-7-7h14" />,
    close: <path d="m18 6-12 12M6 6l12 12" />,
    check: <path d="m5 12 4 4L19 6" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    book: (
      <>
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5v-12Z" />
        <path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20M8 7h7m-7 4h7" />
      </>
    ),
    arrow: <path d="M5 12h14m-7-7 7 7-7 7" />,
    external: (
      <>
        <path d="M14 4h6v6m0-6-9 9" />
        <path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init);
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as ApiErrorPayload;
      if (typeof payload.detail === "string") {
        message = payload.detail;
      } else if (Array.isArray(payload.detail)) {
        message = payload.detail.map((item) => item.msg).filter(Boolean).join(", ") || message;
      } else if (payload.message) {
        message = payload.message;
      }
    } catch {
      message = response.statusText || message;
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function sourceName(source: SourceDocument, index: number): string {
  const possibleNames = ["source", "source_name", "filename", "file_name", "name"];
  for (const key of possibleNames) {
    const value = source.metadata[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return `Source ${index + 1}`;
}

function App() {
  const [health, setHealth] = useState<"checking" | "online" | "offline">("checking");
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [jobs, setJobs] = useState<IngestionStatus[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi there! Upload a CSV document and I’ll help you find the answers inside it. Ask a question whenever you’re ready.",
    },
  ]);
  const [question, setQuestion] = useState("");
  const [isQuerying, setIsQuerying] = useState(false);
  const [chatError, setChatError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const jobsRef = useRef(jobs);

  jobsRef.current = jobs;

  const checkHealth = useCallback(async () => {
    try {
      await requestJson<{ status: string }>("/health");
      setHealth("online");
    } catch {
      setHealth("offline");
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    const intervalId = window.setInterval(() => void checkHealth(), 30_000);
    return () => window.clearInterval(intervalId);
  }, [checkHealth]);

  useEffect(() => {
    let cancelled = false;
    let timeoutId: number;
    let polling = false;

    const poll = async () => {
      if (cancelled || polling) return;
      const activeJobs = jobsRef.current.filter(
        (job) => job.status !== "COMPLETED" && job.status !== "FAILED",
      );
      if (activeJobs.length === 0) {
        timeoutId = window.setTimeout(() => void poll(), 5000);
        return;
      }

      polling = true;
      let nextPollDelay = 2500;
      try {
        const updates = await Promise.all(
          activeJobs.map(async (job) => {
            try {
              const status = await requestJson<IngestionStatus>(
                `/documents/ingestion/${encodeURIComponent(job.workflow_id)}`,
              );
              return { workflowId: job.workflow_id, status };
            } catch (error) {
              return { workflowId: job.workflow_id, error: getErrorMessage(error) };
            }
          }),
        );
        if (cancelled) return;
        if (
          updates.some(
            (item) => "error" in item || ("status" in item && item.status?.progress_error),
          )
        ) {
          nextPollDelay = 15000;
        }

        setJobs((current) =>
          current.map((job) => {
            const update = updates.find((item) => item.workflowId === job.workflow_id);
            if (!update) return job;
            if ("error" in update) return { ...job, pollError: update.error };
            return {
              ...update.status,
              pollError: update.status.progress_error ?? undefined,
            };
          }),
        );
        setFiles((current) =>
          current.map((file) => {
            const update = updates.find(
              (item) => item.workflowId === file.workflowId && "status" in item,
            );
            if (!update || !("status" in update) || !update.status) return file;
            const result = update.status.file_results.find((item) => item.filename === file.name);
            const complete = update.status.status === "COMPLETED";
            const failed = update.status.status === "FAILED";
            return {
              ...file,
              status: complete ? "indexed" : failed ? "failed" : "processing",
              chunks: result?.total_chunks_indexed ?? file.chunks,
            };
          }),
        );
      } finally {
        polling = false;
        if (!cancelled) timeoutId = window.setTimeout(() => void poll(), nextPollDelay);
      }
    };

    timeoutId = window.setTimeout(() => void poll(), 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isQuerying]);

  const addFiles = useCallback(
    (incomingFiles: File[]) => {
      setUploadError("");
      setUploadMessage("");
      const invalidFiles = incomingFiles.filter((file) => !file.name.toLowerCase().endsWith(".csv"));
      if (invalidFiles.length > 0) {
        setUploadError(
          `Only CSV files are supported right now. Remove: ${invalidFiles.map((file) => file.name).join(", ")}`,
        );
      }

      const validFiles = incomingFiles.filter((file) => file.name.toLowerCase().endsWith(".csv"));
      const uniqueFiles = [
        ...selectedFiles,
        ...validFiles.filter(
          (file) =>
            !selectedFiles.some(
              (existing) => existing.name === file.name && existing.size === file.size,
            ),
        ),
      ];
      if (uniqueFiles.length > MAX_FILES_PER_UPLOAD) {
        setUploadError(`You can upload up to ${MAX_FILES_PER_UPLOAD} files at a time.`);
      }
      setSelectedFiles(uniqueFiles.slice(0, MAX_FILES_PER_UPLOAD));
    },
    [selectedFiles],
  );

  const handleFileSelection = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    addFiles(Array.from(event.dataTransfer.files));
  };

  const removeSelectedFile = (fileToRemove: File) => {
    setSelectedFiles((current) =>
      current.filter((file) => file !== fileToRemove),
    );
  };

  const uploadFiles = async () => {
    if (selectedFiles.length === 0 || isUploading) return;
    const filesBeingUploaded = [...selectedFiles];
    setIsUploading(true);
    setUploadError("");
    setUploadMessage("");

    try {
      const formData = new FormData();
      filesBeingUploaded.forEach((file) => formData.append("files", file));
      const result = await requestJson<
        | {
            chunks_created: number;
            files: Array<{ filename: string; chunks_created: number }>;
            total_files: number;
            message: string;
          }
        | {
            workflow_id: string;
            batch_id: string;
            files_total: number;
            file_names: string[];
            message: string;
          }
      >("/documents/upload", { method: "POST", body: formData });

      if ("workflow_id" in result) {
        const newJob: IngestionStatus = {
          workflow_id: result.workflow_id,
          status: "RUNNING",
          files_total: result.files_total,
          files_completed: 0,
          current_filename: null,
          file_results: [],
        };
        setJobs((current) => [...current, newJob]);
        setFiles((current) => [
          ...current,
          ...result.file_names.map((name) => ({
            id: `${result.workflow_id}-${name}`,
            name,
            status: "processing" as const,
            workflowId: result.workflow_id,
            uploadedAt: Date.now(),
          })),
        ]);
      } else {
        setFiles((current) => [
          ...current,
          ...result.files.map((file) => ({
            id: `${Date.now()}-${file.filename}-${Math.random()}`,
            name: file.filename,
            status: "indexed" as const,
            chunks: file.chunks_created,
            uploadedAt: Date.now(),
          })),
        ]);
      }
      setUploadMessage(result.message);
      setSelectedFiles((current) =>
        current.filter((file) => !filesBeingUploaded.includes(file)),
      );
    } catch (error) {
      setUploadError(getErrorMessage(error));
    } finally {
      setIsUploading(false);
    }
  };

  const sendQuestion = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || isQuerying) return;

    setQuestion("");
    setChatError("");
    setMessages((current) => [
      ...current,
      { id: `${Date.now()}-user`, role: "user", text: trimmedQuestion },
    ]);
    setIsQuerying(true);

    try {
      const response = await requestJson<QueryResponse>("/query/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmedQuestion, include_sources: true }),
      });
      setMessages((current) => [
        ...current,
        {
          id: `${Date.now()}-assistant`,
          role: "assistant",
          text: response.answer,
          sources: response.source ?? [],
          processingTimeMs: response.processing_time_ms,
        },
      ]);
    } catch (error) {
      setChatError(getErrorMessage(error));
    } finally {
      setIsQuerying(false);
    }
  };

  const handleQuestionKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendQuestion();
    }
  };

  const startNewChat = () => {
    setMessages([
      {
        id: `${Date.now()}-welcome`,
        role: "assistant",
        text: "Hi there! Upload a CSV document and I’ll help you find the answers inside it. Ask a question whenever you’re ready.",
      },
    ]);
    setChatError("");
  };

  const completedFiles = files.filter((file) => file.status === "indexed").length;
  const activeJob = jobs.find((job) => job.status !== "COMPLETED" && job.status !== "FAILED");

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="MindFiesta home">
          <span className="brand-mark">
            <Icon name="sparkles" size={19} />
          </span>
          <span>mindfiesta</span>
        </a>

        <div className="workspace-picker">
          <div className="workspace-avatar">M</div>
          <div className="workspace-copy">
            <span className="workspace-label">WORKSPACE</span>
            <strong>My knowledge base</strong>
          </div>
          <span className={`connection-dot ${health}`} />
        </div>

        <div className="side-section">
          <span className="side-heading">YOUR SPACE</span>
          <button className="nav-item active" type="button">
            <Icon name="book" size={17} />
            <span>Knowledge base</span>
            <span className="nav-count">{files.length}</span>
          </button>
          <button className="nav-item" type="button" onClick={startNewChat}>
            <Icon name="sparkles" size={17} />
            <span>New conversation</span>
            <span className="shortcut">⌘ K</span>
          </button>
        </div>

        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span className="note-icon"><Icon name="sparkles" size={16} /></span>
            <p>Add your documents and get answers grounded in the files you upload.</p>
          </div>
          <div className="profile-row">
            <div className="profile-avatar">S</div>
            <div className="profile-copy">
              <strong>Personal workspace</strong>
              <span>Local session</span>
            </div>
            <span className="profile-menu">···</span>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-slash">/</span>
            <strong>Knowledge base</strong>
          </div>
          <div className="topbar-right">
            <span className={`api-status ${health}`}>
              <span className="status-dot" />
              {health === "online" ? "API connected" : health === "offline" ? "API unavailable" : "Connecting"}
            </span>
            <span className="topbar-divider" />
            <button className="help-button" type="button" onClick={() => window.open(`${API_BASE_URL}/docs`, "_blank", "noopener,noreferrer")}>
              API docs <Icon name="external" size={14} />
            </button>
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> YOUR PERSONAL KNOWLEDGE SPACE</div>
              <h1>Make sense of <span>your information.</span></h1>
              <p>Bring your documents together, then ask anything you want to know.</p>
            </div>
            <button className="new-chat-button" type="button" onClick={startNewChat}>
              <Icon name="plus" size={17} /> New conversation
            </button>
          </div>

          <div className="workspace-grid">
            <section className="chat-card" aria-label="Ask your documents">
              <div className="chat-header">
                <div className="chat-title">
                  <div className="chat-title-icon"><Icon name="sparkles" size={18} /></div>
                  <div>
                    <h2>Ask your knowledge base</h2>
                    <p>Answers grounded in your uploaded documents</p>
                  </div>
                </div>
                <button className="quiet-button" type="button" onClick={startNewChat}>Clear chat</button>
              </div>

              <div className="messages" aria-live="polite">
                {messages.map((message) => (
                  <article className={`message ${message.role}`} key={message.id}>
                    {message.role === "assistant" && (
                      <div className="message-avatar"><Icon name="sparkles" size={15} /></div>
                    )}
                    <div className="message-body">
                      <span className="message-author">{message.role === "assistant" ? "MindFiesta" : "You"}</span>
                      <p className="message-text">{message.text}</p>
                      {message.sources && message.sources.length > 0 && (
                        <details className="sources">
                          <summary>
                            <Icon name="book" size={14} />
                            {message.sources.length} {message.sources.length === 1 ? "source" : "sources"}
                            <span className="source-summary-arrow"><Icon name="arrow" size={13} /></span>
                          </summary>
                          <div className="source-list">
                            {message.sources.map((source, index) => (
                              <div className="source-item" key={`${sourceName(source, index)}-${index}`}>
                                <span className="source-file-icon"><Icon name="file" size={15} /></span>
                                <div className="source-detail">
                                  <strong>{sourceName(source, index)}</strong>
                                  <p>{source.content}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                      {typeof message.processingTimeMs === "number" && (
                        <span className="response-time">
                          <Icon name="clock" size={12} />
                          {message.processingTimeMs < 1000
                            ? `${Math.round(message.processingTimeMs)} ms`
                            : `${(message.processingTimeMs / 1000).toFixed(1)} s`}
                        </span>
                      )}
                    </div>
                  </article>
                ))}
                {isQuerying && (
                  <article className="message assistant">
                    <div className="message-avatar"><Icon name="sparkles" size={15} /></div>
                    <div className="message-body">
                      <span className="message-author">MindFiesta</span>
                      <div className="typing-indicator" aria-label="Thinking">
                        <span /><span /><span />
                      </div>
                    </div>
                  </article>
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="composer-wrap">
                {chatError && <p className="inline-error" role="alert">{chatError}</p>}
                <form className="composer" onSubmit={(event) => void sendQuestion(event)}>
                  <textarea
                    aria-label="Your question"
                    placeholder="Ask a question about your documents..."
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    onKeyDown={handleQuestionKeyDown}
                    rows={1}
                    disabled={isQuerying}
                  />
                  <div className="composer-footer">
                    <span><Icon name="sparkles" size={13} /> Grounded in your sources</span>
                    <button
                      className="send-button"
                      type="submit"
                      aria-label="Send question"
                      disabled={!question.trim() || isQuerying}
                    >
                      <Icon name="send" size={16} />
                    </button>
                  </div>
                </form>
                <p className="composer-hint">Enter to send <span>·</span> Shift + Enter for a new line</p>
              </div>
            </section>

            <aside className="library-column">
              <section className="library-card">
                <div className="library-heading">
                  <div>
                    <h2>Your sources</h2>
                    <p>Documents in this session</p>
                  </div>
                  <span className="file-count">{files.length}</span>
                </div>

                <div
                  className={`drop-zone${isDragging ? " dragging" : ""}`}
                  onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
                  onDragOver={(event) => event.preventDefault()}
                  onDragLeave={(event) => {
                    if (event.currentTarget === event.target) setIsDragging(false);
                  }}
                  onDrop={handleDrop}
                >
                  <div className="upload-icon"><Icon name="upload" size={19} /></div>
                  <strong>Drop your CSV files here</strong>
                  <span>or <button type="button" onClick={() => fileInputRef.current?.click()}>browse files</button></span>
                  <small>CSV files · up to {MAX_FILES_PER_UPLOAD} at a time</small>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    multiple
                    hidden
                    onChange={handleFileSelection}
                  />
                </div>

                {selectedFiles.length > 0 && (
                  <div className="selected-files">
                    <div className="selected-heading">
                      <span>Ready to upload <b>{selectedFiles.length}</b></span>
                      <button type="button" onClick={() => setSelectedFiles([])}>Remove all</button>
                    </div>
                    {selectedFiles.map((file) => (
                      <div className="selected-file" key={`${file.name}-${file.size}-${file.lastModified}`}>
                        <span className="file-icon"><Icon name="file" size={16} /></span>
                        <span className="selected-file-name">{file.name}</span>
                        <small>{formatBytes(file.size)}</small>
                        <button
                          className="remove-file"
                          type="button"
                          aria-label={`Remove ${file.name}`}
                          onClick={() => removeSelectedFile(file)}
                        >
                          <Icon name="close" size={14} />
                        </button>
                      </div>
                    ))}
                    <button
                      className="upload-button"
                      type="button"
                      onClick={() => void uploadFiles()}
                      disabled={isUploading}
                    >
                      {isUploading ? <span className="button-spinner" /> : <Icon name="upload" size={16} />}
                      {isUploading ? "Uploading..." : "Upload and index"}
                      {!isUploading && <Icon name="arrow" size={15} />}
                    </button>
                  </div>
                )}

                {uploadError && <p className="upload-alert" role="alert">{uploadError}</p>}
                {uploadMessage && <p className="upload-success"><Icon name="check" size={14} /> {uploadMessage}</p>}
              </section>

              <section className="documents-card">
                <div className="documents-heading">
                  <h3>In this session</h3>
                  {completedFiles > 0 && <span>{completedFiles} indexed</span>}
                </div>
                {files.length === 0 ? (
                  <div className="empty-library">
                    <div className="empty-library-icon"><Icon name="file" size={18} /></div>
                    <strong>Your sources will appear here</strong>
                    <p>Upload a CSV to start building your knowledge base.</p>
                  </div>
                ) : (
                  <div className="document-list">
                    {[...files].reverse().map((file) => (
                      <div className="document-row" key={file.id}>
                        <span className={`document-icon ${file.status}`}><Icon name="file" size={16} /></span>
                        <div className="document-info">
                          <strong title={file.name}>{file.name}</strong>
                          <span>
                            {file.status === "indexed"
                              ? `${file.chunks ?? 0} chunks · indexed`
                              : file.status === "failed"
                                ? "Indexing failed"
                                : "Indexing in progress"}
                          </span>
                        </div>
                        <span className={`document-status ${file.status}`}>
                          {file.status === "indexed" ? <Icon name="check" size={13} /> : file.status === "processing" ? <span className="mini-spinner" /> : <Icon name="close" size={13} />}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {activeJob && (
                  <div className="ingestion-progress">
                    <div className="progress-copy">
                      <span>Indexing documents</span>
                      <b>{activeJob.files_completed}/{activeJob.files_total}</b>
                    </div>
                    <div className="progress-track"><span style={{ width: `${activeJob.files_total ? (activeJob.files_completed / activeJob.files_total) * 100 : 0}%` }} /></div>
                    {activeJob.progress_error
                      ? <small>{activeJob.progress_error} Retrying automatically.</small>
                      : activeJob.pollError
                        ? <small>Unable to refresh progress. Retrying automatically.</small>
                      : activeJob.current_filename && <small>Working on {activeJob.current_filename}</small>}
                  </div>
                )}
                <div className="privacy-note">
                  <span className="privacy-mark"><Icon name="book" size={15} /></span>
                  <p>Answers use the context of your indexed sources.</p>
                </div>
              </section>

              <div className="space-stats">
                <div><span className="stat-number">{files.length}</span><span className="stat-label">documents</span></div>
                <span className="stats-divider" />
                <div><span className="stat-number">{completedFiles}</span><span className="stat-label">ready to ask</span></div>
              </div>
            </aside>
          </div>
          <footer className="page-footer">
            <span>Made for curious minds.</span>
            <span>CSV only for now <span className="footer-dot">·</span> more formats coming soon</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
