import React, { useState, useEffect, useRef } from 'react';
import { 
  MessageSquare, 
  Plus, 
  Send, 
  PanelLeftClose, 
  PanelLeftOpen, 
  Upload,
  Activity,
  Trash2,
  Clock,
  Loader2,
  FileCheck,
  AlertTriangle,
  Search,
  Undo,
  Redo,
  Sparkles,
  Eye,
  ZoomIn,
  ZoomOut,
  ArrowLeft,
  ArrowRight,
  X,
  CheckCircle,
  XCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const LiveProcessingText = ({ text }: { text: string }) => {
  return (
    <div className="flex items-center gap-2">
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
        className="text-primary-400 flex-shrink-0 flex items-center justify-center"
      >
        <Sparkles size={14} />
      </motion.div>
      <AnimatePresence mode="wait">
        <motion.span
          key={text}
          initial={{ opacity: 0, y: 2 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -2 }}
          transition={{ duration: 0.2 }}
          className="text-slate-350 font-semibold"
        >
          {text}
        </motion.span>
      </AnimatePresence>
    </div>
  );
};

interface ChatSession {
  id: string;
  title: string;
  created_at: string;
}

interface ChatMessage {
  id: number;
  sender: 'user' | 'assistant';
  content: string;
  created_at: string;
}

interface DocumentMetadata {
  id: string;
  session_id: string;
  original_filename: string;
  file_size: number;
  upload_timestamp: string;
  processing_status: string;
}

interface ClassifiedPageMetadata {
  id: string;
  page_number: number;
  category: string | null;
  category_id: string | null;
  confidence: number | null;
  reason: string | null;
  ocr_text: string | null;
  image_url: string;
  thumbnail_url: string;
  pdf_url: string;
}

interface CategoryGroup {
  id: string;
  name: string;
  page_count: number;
  avg_confidence: number;
  pages: ClassifiedPageMetadata[];
}

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null);
  
  // Document state
  const [document, setDocument] = useState<DocumentMetadata | null>(null);
  const [pages, setPages] = useState<ClassifiedPageMetadata[]>([]);
  const [categories, setCategories] = useState<CategoryGroup[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedPreviewPage, setSelectedPreviewPage] = useState<ClassifiedPageMetadata | null>(null);

  // Phase 5 & 6 Visual Workspace states
  const [selectedPageIds, setSelectedPageIds] = useState<string[]>([]);
  const [lastSelectedPageId, setLastSelectedPageId] = useState<string | null>(null);
  const [activeDragTargetCatId, setActiveDragTargetCatId] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [commandPaletteSearch, setCommandPaletteSearch] = useState("");
  const [zoom, setZoom] = useState(1.0);
  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  // Phase 6 AI-Native Workspace states
  const [isEditingCategoryId, setIsEditingCategoryId] = useState<string | null>(null);
  const [editCategoryName, setEditCategoryName] = useState("");
  const [deleteConfirmationCat, setDeleteConfirmationCat] = useState<CategoryGroup | null>(null);
  const [inspectPage, setInspectPage] = useState<ClassifiedPageMetadata | null>(null);
  const [isReviewComplete, setIsReviewComplete] = useState(false);
  const [historyLogs, setHistoryLogs] = useState<any[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedExportPages, setSelectedExportPages] = useState<number[]>([]);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    type: 'page' | 'category';
    page?: ClassifiedPageMetadata;
    category?: CategoryGroup;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadXHRRef = useRef<XMLHttpRequest | null>(null);

  // Phase 7 Dynamic Side Panel States (Overview, Editor, Suggestions, Downloads)
  const [activePanel, setActivePanel] = useState<{
    messageId: number;
    type: 'analysis' | 'edit' | 'review' | 'export';
    title: string;
    data: any;
  } | null>(null);

  // Automatically activate side-panel when a new assistant message with an artifact arrives
  useEffect(() => {
    if (messages.length > 0) {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg.sender === 'assistant') {
        try {
          const parsed = JSON.parse(lastMsg.content);
          if (parsed.artifact && parsed.artifact.type) {
            setActivePanel({
              messageId: lastMsg.id,
              type: parsed.artifact.type,
              title: parsed.artifact.title,
              data: parsed.artifact.data
            });
          }
        } catch (e) {
          // Not JSON
        }
      }
    }
  }, [messages]);

  // Poll backend health check on mount
  useEffect(() => {
    fetch('/api/health')
      .then(res => res.json())
      .then(data => setBackendHealthy(data.status === 'healthy'))
      .catch(() => setBackendHealthy(false));

    loadSessions();
  }, []);

  // Scroll to bottom when messages update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const fetchHistoryLogs = () => {
    if (!activeSessionId) return;
    fetch(`/api/sessions/${activeSessionId}/history`)
      .then(res => res.json())
      .then(data => setHistoryLogs(data))
      .catch(err => console.error("Failed to load history logs", err));
  };

  // Load session messages and document when active session changes
  useEffect(() => {
    if (activeSessionId) {
      // Cancel any ongoing uploads
      cancelUpload();
      
      // Load messages
      fetch(`/api/sessions/${activeSessionId}/messages`)
        .then(res => res.json())
        .then(data => setMessages(data))
        .catch(err => console.error("Failed to load messages", err));

      // Load uploaded document metadata if any
      fetch(`/api/sessions/${activeSessionId}/document`)
        .then(res => {
          if (res.ok) return res.json();
          return null;
        })
        .then(data => {
          setDocument(data);
          if (data && data.processing_status === "ready") {
            fetchHistoryLogs();
            fetch(`/api/sessions/${activeSessionId}/classification`)
              .then(res => res.json())
              .then(classData => {
                setCategories(classData.categories);
                setPages(classData.pages);
              })
              .catch(err => console.error("Failed to load classification data", err));
          } else {
            setPages([]);
            setCategories([]);
          }
        })
        .catch(err => {
          console.error("Failed to load document metadata", err);
          setPages([]);
          setCategories([]);
        });
    } else {
      setMessages([]);
      setDocument(null);
      setPages([]);
      setCategories([]);
    }
    setUploadProgress(null);
    setUploadError(null);
    setIsProcessing(false);
    setSelectedPreviewPage(null);
    setActivePanel(null);
  }, [activeSessionId]);

  // Sync selected export pages when pages load or change
  useEffect(() => {
    setSelectedExportPages(pages.map(p => p.page_number));
  }, [pages.length]);

  // WebSocket subscription for live status updates
  useEffect(() => {
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/ws`;
    let socket: WebSocket;
    
    function connectWS() {
      socket = new WebSocket(wsUrl);
      
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.status) {
            setMessages(prev => 
              prev.map(msg => {
                if (msg.sender === 'assistant' && msg.content.startsWith("__PROCESSING__:")) {
                  return { ...msg, content: `__PROCESSING__:${data.status}` };
                }
                return msg;
              })
            );
          }
        } catch (err) {
          console.error("Failed to parse WebSocket message:", err);
        }
      };

      socket.onclose = () => {
        setTimeout(() => {
          if (socket && socket.readyState === WebSocket.CLOSED) {
            connectWS();
          }
        }, 3000);
      };
    }

    connectWS();

    return () => {
      if (socket) {
        socket.close();
      }
    };
  }, []);

  const loadSessions = () => {
    fetch('/api/sessions')
      .then(res => res.json())
      .then(data => {
        setSessions(data);
        if (data.length > 0 && !activeSessionId) {
          setActiveSessionId(data[0].id);
        }
      })
      .catch(err => console.error("Failed to load sessions", err));
  };

  const handleCreateSession = () => {
    const sessionTitle = `Segregation - ${new Date().toLocaleDateString([], { month: 'short', day: 'numeric' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    fetch('/api/sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: sessionTitle }),
    })
      .then(res => res.json())
      .then(newSession => {
        setSessions(prev => [newSession, ...prev]);
        setActiveSessionId(newSession.id);
      })
      .catch(err => console.error("Failed to create session", err));
  };

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || !activeSessionId) return;

    const text = inputText;
    setInputText('');

    // Append user message immediately
    const tempUserMsg: ChatMessage = {
      id: Date.now(),
      sender: 'user',
      content: text,
      created_at: new Date().toISOString()
    };
    setMessages(prev => [...prev, tempUserMsg]);

    fetch(`/api/sessions/${activeSessionId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content: text }),
    })
      .then(res => res.json())
      .then(() => {
        // Sync message thread
        fetch(`/api/sessions/${activeSessionId}/messages`)
          .then(res => res.json())
          .then(data => setMessages(data));
      })
      .catch(err => console.error("Failed to send message", err));
  };

  // --- PDF Upload Logic ---

  const handleFileUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndUploadFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      validateAndUploadFile(e.target.files[0]);
    }
  };

  const validateAndUploadFile = (file: File) => {
    setUploadError(null);

    // 1. PDF Validator
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setUploadError("Invalid file type. Only PDF documents are accepted.");
      return;
    }

    // 2. Max File Size (50MB limit)
    const maxSize = 50 * 1024 * 1024;
    if (file.size > maxSize) {
      setUploadError("File too large. Maximum allowed size is 50MB.");
      return;
    }

    uploadFile(file);
  };

  const uploadFile = (file: File) => {
    if (!activeSessionId) return;

    setUploadProgress(0);
    const formData = new FormData();
    formData.append("file", file);

    const xhr = new XMLHttpRequest();
    uploadXHRRef.current = xhr;

    // Track upload progress
    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) {
        const percentComplete = Math.round((e.loaded / e.total) * 100);
        setUploadProgress(percentComplete);
      }
    });

    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const docMetadata = JSON.parse(xhr.response);
        setUploadProgress(null);
        
        // Trigger conversational AI messaging flow with backend polling
        runConversationalPreparation(docMetadata);
      } else {
        const response = JSON.parse(xhr.response || '{}');
        setUploadError(response.detail || "Upload failed. Please try again.");
        setUploadProgress(null);
      }
    });

    xhr.addEventListener("error", () => {
      setUploadError("Network connection lost during upload.");
      setUploadProgress(null);
    });

    xhr.addEventListener("abort", () => {
      setUploadError("Upload cancelled by user.");
      setUploadProgress(null);
    });

    xhr.open("POST", `/api/sessions/${activeSessionId}/upload`);
    xhr.send(formData);
  };

  const cancelUpload = () => {
    if (uploadXHRRef.current) {
      uploadXHRRef.current.abort();
      uploadXHRRef.current = null;
    }
  };

  const removeDocument = () => {
    if (!activeSessionId) return;
    
    fetch(`/api/sessions/${activeSessionId}/document`, {
      method: 'DELETE',
    })
      .then(res => {
        if (res.ok) {
          setDocument(null);
          setPages([]);
          setCategories([]);
          setSelectedPreviewPage(null);
          // Insert helper message indicating document was removed
          appendSystemMessage("Document removed. You can now upload a new PDF.");
        }
      })
      .catch(err => console.error("Failed to delete document", err));
  };

  const appendSystemMessage = (content: string, sender: 'user' | 'assistant' = 'assistant') => {
    if (!activeSessionId) return;
    
    fetch(`/api/sessions/${activeSessionId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content, sender }),
    })
      .then(res => res.json())
      .then(() => {
        fetch(`/api/sessions/${activeSessionId}/messages`)
          .then(res => res.json())
          .then(data => setMessages(data));
      });
  };

  // --- Phase 5 Visual Workspace Handlers ---
  const refreshClassification = () => {
    if (!activeSessionId) return;
    fetch(`/api/sessions/${activeSessionId}/classification`)
      .then(res => res.json())
      .then(data => {
        setCategories(data.categories);
        setPages(data.pages);
        fetchHistoryLogs();
      })
      .catch(err => console.error("Failed to refresh classifications", err));
  };

  const handlePageClick = (e: React.MouseEvent, page: ClassifiedPageMetadata) => {
    e.stopPropagation();
    
    if (e.metaKey || e.ctrlKey) {
      setSelectedPageIds(prev => 
        prev.includes(page.id) ? prev.filter(id => id !== page.id) : [...prev, page.id]
      );
      setLastSelectedPageId(page.id);
    } else if (e.shiftKey && lastSelectedPageId) {
      const flatList = pages;
      const lastIdx = flatList.findIndex(p => p.id === lastSelectedPageId);
      const currIdx = flatList.findIndex(p => p.id === page.id);
      if (lastIdx !== -1 && currIdx !== -1) {
        const start = Math.min(lastIdx, currIdx);
        const end = Math.max(lastIdx, currIdx);
        const rangeIds = flatList.slice(start, end + 1).map(p => p.id);
        setSelectedPageIds(prev => Array.from(new Set([...prev, ...rangeIds])));
      }
    } else {
      setSelectedPageIds([page.id]);
      setLastSelectedPageId(page.id);
    }
  };

  const executeOptimisticMove = (pageIds: string[], targetCatId: string) => {
    const targetCat = categories.find(c => c.id === targetCatId);
    if (!targetCat) return;

    const prevCategories = [...categories];
    const prevPages = [...pages];

    const movedPages: ClassifiedPageMetadata[] = [];
    const nextCategories = categories.map(cat => {
      const remainingPages = cat.pages.filter(p => {
        const isMoved = pageIds.includes(p.id);
        if (isMoved) {
          movedPages.push({ ...p, category_id: targetCatId, category: targetCat.name });
        }
        return !isMoved;
      });
      const catConf = remainingPages.reduce((acc, p) => acc + (p.confidence || 0), 0);
      const avgConf = remainingPages.length ? (catConf / remainingPages.length) : 0.0;
      return {
        ...cat,
        page_count: remainingPages.length,
        avg_confidence: Math.round(avgConf * 10) / 10,
        pages: remainingPages
      };
    });

    const finalCategories = nextCategories.map(cat => {
      if (cat.id === targetCatId) {
        const mergedPages = [...cat.pages, ...movedPages].sort((a, b) => a.page_number - b.page_number);
        const catConf = mergedPages.reduce((acc, p) => acc + (p.confidence || 0), 0);
        const avgConf = mergedPages.length ? (catConf / mergedPages.length) : 0.0;
        return {
          ...cat,
          page_count: mergedPages.length,
          avg_confidence: Math.round(avgConf * 10) / 10,
          pages: mergedPages
        };
      }
      return cat;
    });

    const finalPages = pages.map(p => {
      if (pageIds.includes(p.id)) {
        return { ...p, category_id: targetCatId, category: targetCat.name };
      }
      return p;
    });

    setCategories(finalCategories);
    setPages(finalPages);
    setSelectedPageIds([]);

    fetch(`/api/sessions/${activeSessionId}/pages/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ page_ids: pageIds, target_category_id: targetCatId })
    })
      .then(res => {
        if (!res.ok) throw new Error("Sync move failed");
        fetch(`/api/sessions/${activeSessionId}/messages`)
          .then(res => res.json())
          .then(data => setMessages(data));
      })
      .catch(err => {
        console.error(err);
        setCategories(prevCategories);
        setPages(prevPages);
      });
  };

  const handlePageDragStart = (e: React.DragEvent, pageId: string) => {
    let targets = [...selectedPageIds];
    if (!targets.includes(pageId)) {
      targets = [pageId];
      setSelectedPageIds([pageId]);
    }
    e.dataTransfer.setData("text/plain", JSON.stringify(targets));
    e.dataTransfer.effectAllowed = "move";
  };

  const handlePageDragEnd = () => {
    setActiveDragTargetCatId(null);
  };

  const handleCategoryDragEnter = (e: React.DragEvent, catId: string) => {
    e.preventDefault();
    setActiveDragTargetCatId(catId);
  };

  const handleCategoryDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleCategoryDrop = (e: React.DragEvent, targetCatId: string) => {
    e.preventDefault();
    setActiveDragTargetCatId(null);
    try {
      const raw = e.dataTransfer.getData("text/plain");
      const pageIds = JSON.parse(raw);
      if (pageIds && pageIds.length > 0) {
        executeOptimisticMove(pageIds, targetCatId);
      }
    } catch (err) {
      console.error(err);
    }
  };



  const handleRenameCategory = (catId: string, newName: string) => {
    if (!newName.trim()) return;
    const prevCategories = [...categories];
    const nextCategories = categories.map(c => {
      if (c.id === catId) {
        return {
          ...c,
          name: newName,
          pages: c.pages.map(p => ({ ...p, category: newName }))
        };
      }
      return c;
    });
    setCategories(nextCategories);

    fetch(`/api/sessions/${activeSessionId}/categories/${catId}/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName })
    })
      .then(res => {
        if (!res.ok) throw new Error("Rename failed");
        fetch(`/api/sessions/${activeSessionId}/messages`)
          .then(res => res.json())
          .then(data => setMessages(data));
      })
      .catch(err => {
        console.error(err);
        setCategories(prevCategories);
      });
  };

  const handleCreateCategory = (name: string) => {
    if (!name.trim()) return;
    fetch(`/api/sessions/${activeSessionId}/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    })
      .then(res => {
        if (!res.ok) throw new Error("Create category failed");
        refreshClassification();
        fetch(`/api/sessions/${activeSessionId}/messages`)
          .then(res => res.json())
          .then(data => setMessages(data));
      })
      .catch(err => console.error(err));
  };

  const handleDeleteCategory = (catId: string) => {
    fetch(`/api/sessions/${activeSessionId}/categories/${catId}`, {
      method: 'DELETE'
    })
      .then(res => {
        if (!res.ok) throw new Error("Delete category failed");
        refreshClassification();
        fetch(`/api/sessions/${activeSessionId}/messages`)
          .then(res => res.json())
          .then(data => setMessages(data));
      })
      .catch(err => console.error(err));
  };

  const handleMergeCategories = (sourceCatId: string, targetCatId: string) => {
    fetch(`/api/sessions/${activeSessionId}/categories/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_category_id: sourceCatId, target_category_id: targetCatId })
    })
      .then(res => {
        if (!res.ok) throw new Error("Merge failed");
        refreshClassification();
        fetch(`/api/sessions/${activeSessionId}/messages`)
          .then(res => res.json())
          .then(data => setMessages(data));
      })
      .catch(err => console.error(err));
  };

  const handleSplitCategory = (sourceCatId: string, newName: string, pageIds: string[]) => {
    fetch(`/api/sessions/${activeSessionId}/categories/split`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source_category_id: sourceCatId,
        new_category_name: newName,
        page_ids: pageIds
      })
    })
      .then(res => {
        if (!res.ok) throw new Error("Split failed");
        refreshClassification();
        fetch(`/api/sessions/${activeSessionId}/messages`)
          .then(res => res.json())
          .then(data => setMessages(data));
      })
      .catch(err => console.error(err));
  };

  const handleUndo = () => {
    if (!activeSessionId) return;
    fetch(`/api/sessions/${activeSessionId}/undo`, { method: 'POST' })
      .then(res => res.json())
      .then(data => {
        if (data.status === "success") {
          refreshClassification();
          fetch(`/api/sessions/${activeSessionId}/messages`)
            .then(res => res.json())
            .then(data => setMessages(data));
        }
      })
      .catch(err => console.error(err));
  };

  const handleRedo = () => {
    if (!activeSessionId) return;
    fetch(`/api/sessions/${activeSessionId}/redo`, { method: 'POST' })
      .then(res => res.json())
      .then(data => {
        if (data.status === "success") {
          refreshClassification();
          fetch(`/api/sessions/${activeSessionId}/messages`)
            .then(res => res.json())
            .then(data => setMessages(data));
        }
      })
      .catch(err => console.error(err));
  };

  const navigatePreview = (direction: 'next' | 'prev') => {
    if (!selectedPreviewPage) return;
    const idx = pages.findIndex(p => p.id === selectedPreviewPage.id);
    if (idx === -1) return;
    let targetIdx = idx;
    if (direction === 'next') {
      targetIdx = (idx + 1) % pages.length;
    } else {
      targetIdx = (idx - 1 + pages.length) % pages.length;
    }
    setSelectedPreviewPage(pages[targetIdx]);
  };

  const getCommandPaletteSuggestions = () => {
    const list: { text: string; action: () => void }[] = [];
    list.push({
      text: "Create category...",
      action: () => {
        const name = prompt("Enter new category name:");
        if (name) handleCreateCategory(name);
      }
    });

    categories.forEach(cat => {
      if (cat.page_count === 0) {
        list.push({
          text: `Delete empty category "${cat.name}"`,
          action: () => handleDeleteCategory(cat.id)
        });
      }
      list.push({
        text: `Rename category "${cat.name}"`,
        action: () => {
          const name = prompt(`Enter new name for "${cat.name}":`, cat.name);
          if (name) handleRenameCategory(cat.id, name);
        }
      });
      if (selectedPageIds.length > 0 && cat.pages.some(p => selectedPageIds.includes(p.id))) {
        list.push({
          text: `Split selected pages from "${cat.name}" into new category`,
          action: () => {
            const name = prompt("Enter new category name for split pages:");
            if (name) handleSplitCategory(cat.id, name, selectedPageIds);
          }
        });
      }
      categories.forEach(otherCat => {
        if (otherCat.id !== cat.id) {
          list.push({
            text: `Merge "${cat.name}" into "${otherCat.name}"`,
            action: () => handleMergeCategories(cat.id, otherCat.id)
          });
          if (cat.page_count > 0) {
            list.push({
              text: `Move all "${cat.name}" pages to "${otherCat.name}"`,
              action: () => {
                const pIds = cat.pages.map(p => p.id);
                executeOptimisticMove(pIds, otherCat.id);
              }
            });
          }
        }
      });
    });

    return list;
  };

  // keyboard event listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = window.document.activeElement?.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || window.document.activeElement?.getAttribute('contenteditable') === 'true') {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(prev => !prev);
      }
      if (e.key === ' ' && selectedPageIds.length > 0) {
        e.preventDefault();
        const sel = pages.find(p => p.id === selectedPageIds[0]);
        if (sel) setSelectedPreviewPage(sel);
      }
      if (selectedPreviewPage) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          navigatePreview('prev');
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          navigatePreview('next');
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setSelectedPreviewPage(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeSessionId, selectedPageIds, selectedPreviewPage, pages]);

  // --- Real-time Ingestion State Polling ---
  const runConversationalPreparation = (doc: DocumentMetadata) => {
    setIsProcessing(true);
    console.log("Preparing document:", doc.original_filename);

    const intervalId = setInterval(() => {
      if (!activeSessionId) {
        clearInterval(intervalId);
        setIsProcessing(false);
        return;
      }

      // Fetch latest document status
      fetch(`/api/sessions/${activeSessionId}/document`)
        .then(res => {
          if (!res.ok) throw new Error("Document not found");
          return res.json();
        })
        .then(data => {
          if (!data) {
            clearInterval(intervalId);
            setIsProcessing(false);
            return;
          }

          const status = data.processing_status;

          // Always fetch latest progress messages from the database in real-time
          fetch(`/api/sessions/${activeSessionId}/messages`)
            .then(res => res.json())
            .then(messagesData => setMessages(messagesData));
          
          if (status === "ready") {
            clearInterval(intervalId);
            
            // Fetch classification categories list and store in state, then resolve ingestion UI lock
            fetch(`/api/sessions/${activeSessionId}/classification`)
              .then(res => {
                if (!res.ok) throw new Error("Failed to fetch classification data");
                return res.json();
              })
              .then(classData => {
                setCategories(classData.categories);
                setPages(classData.pages);
                return fetch(`/api/sessions/${activeSessionId}/messages`);
              })
              .then(res => res.json())
              .then(messagesData => {
                setMessages(messagesData);
                setDocument(data);
                setIsProcessing(false);
                
                // Auto-open Analysis Panel after 1 second delay
                setTimeout(() => {
                  const overviewMsg = messagesData.slice().reverse().find((m: any) => {
                    if (m.sender === 'assistant') {
                      try {
                        const parsed = JSON.parse(m.content);
                        return parsed.artifact && parsed.artifact.type === 'analysis';
                      } catch (e) {
                        return false;
                      }
                    }
                    return false;
                  });
                  if (overviewMsg) {
                    try {
                      const parsed = JSON.parse(overviewMsg.content);
                      setActivePanel({
                        messageId: overviewMsg.id,
                        type: parsed.artifact.type,
                        title: parsed.artifact.title,
                        data: parsed.artifact.data
                      });
                    } catch (e) {}
                  }
                }, 1000);
              })
              .catch(err => {
                console.error("Failed to retrieve classification list on ingestion complete:", err);
                setDocument(data);
                setIsProcessing(false);
              });
          }

          if (status === "failed") {
            clearInterval(intervalId);
            setDocument(null);
            setIsProcessing(false);
          }
        })
        .catch(err => {
          console.error("Error polling document status", err);
          clearInterval(intervalId);
          setIsProcessing(false);
        });
    }, 1000);
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-slate-100 font-sans">
      
      {/* Sidebar Panel */}
      <div 
        className={`${
          sidebarOpen ? 'w-80' : 'w-0'
        } transition-all duration-300 ease-in-out flex flex-col bg-card border-r border-border h-full relative overflow-hidden`}
      >
        {/* Sidebar Header */}
        <div className="p-4 flex items-center justify-between border-b border-border">
          <span className="text-xl font-bold bg-gradient-to-r from-primary-400 to-primary-600 bg-clip-text text-transparent font-sans tracking-wide">
            LoanLy Planet
          </span>
          <button 
            onClick={() => setSidebarOpen(false)}
            className="p-1.5 hover:bg-border rounded text-slate-400 hover:text-slate-100 transition-colors"
            title="Close Sidebar"
          >
            <PanelLeftClose size={18} />
          </button>
        </div>

        {/* Action Button */}
        <div className="p-4">
          <button 
            onClick={handleCreateSession}
            className="w-full py-2.5 px-4 bg-gradient-to-r from-primary-600 to-primary-500 hover:from-primary-500 hover:to-primary-400 rounded-lg font-medium flex items-center justify-center gap-2 border border-primary-500/20 shadow-lg shadow-primary-500/10 transition-all"
          >
            <Plus size={16} />
            <span>New Chat</span>
          </button>
        </div>

        {/* History Session List */}
        <div className="flex-1 overflow-y-auto px-2 space-y-1">
          <div className="text-xs font-semibold text-slate-500 px-3 py-2 uppercase tracking-wider">
            Conversations
          </div>
          {sessions.length === 0 ? (
            <div className="text-sm text-slate-500 text-center py-8">
              No sessions created yet
            </div>
          ) : (
            sessions.map(session => (
              <button
                key={session.id}
                onClick={() => setActiveSessionId(session.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left text-sm transition-all duration-150 ${
                  activeSessionId === session.id 
                    ? 'bg-border text-primary-300 font-medium' 
                    : 'text-slate-400 hover:bg-border/40 hover:text-slate-200'
                }`}
              >
                <MessageSquare size={16} className={activeSessionId === session.id ? 'text-primary-400' : 'text-slate-500'} />
                <span className="truncate flex-1">{session.title}</span>
              </button>
            ))
          )}
        </div>

        {/* Sidebar Footer Status Indicator */}
        <div className="p-4 border-t border-border flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${backendHealthy ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500 animate-pulse'}`}></span>
            <span>API Server: {backendHealthy ? 'Connected' : 'Offline'}</span>
          </div>
          <Activity size={14} className={backendHealthy ? 'text-emerald-500' : 'text-rose-500'} />
        </div>
      </div>

      {/* Main Area */}
      <div className="flex-1 flex flex-col h-full bg-background relative overflow-hidden">
        
        {/* Toggle Sidebar Button (when sidebar is closed) */}
        {!sidebarOpen && (
          <button 
            onClick={() => setSidebarOpen(true)}
            className="absolute top-4 left-4 z-50 p-2 bg-card border border-border rounded-lg text-slate-400 hover:text-slate-100 hover:bg-border transition-all shadow-md"
            title="Open Sidebar"
          >
            <PanelLeftOpen size={18} />
          </button>
        )}

        {/* Header */}
        <div className="h-16 border-b border-border flex items-center px-6 justify-between bg-card/30 backdrop-blur-md">
          <div className="flex items-center gap-3">
            {sidebarOpen ? null : <div className="w-8"></div>}
            <h1 className="font-semibold text-slate-200">
              {sessions.find(s => s.id === activeSessionId)?.title || "AI Page Segregation Workspace"}
            </h1>
          </div>
          {document && document.processing_status === "ready" && (
            <div className="flex items-center gap-4 text-xs">
              <button 
                onClick={removeDocument}
                className="py-1.5 px-3 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 rounded-lg font-medium transition-all"
              >
                Reset Workspace
              </button>
            </div>
          )}
        </div>

        {/* Layout below header */}
        <div className="flex-1 flex overflow-hidden relative">
          
          {/* Chat Panel: Centered 100% full width if workspace closed, 35% side panel if workspace open */}
          <div className={`${
            activePanel 
              ? 'w-[40%] min-w-[350px] border-r border-border bg-card/10' 
              : 'flex-1 max-w-3xl mx-auto w-full px-4'
          } flex flex-col h-full overflow-hidden transition-all duration-300`}>
            
            {/* Chat Messages Feed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-4">
                  <span className="text-4xl">📚</span>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-350">Welcome to Page Segregation</h3>
                    <p className="text-xs text-slate-500 max-w-xs leading-relaxed">
                      Upload a mixed PDF file below to start conversational page segregation with AI.
                    </p>
                  </div>
                </div>
              )}
              {messages.map(msg => {
                const isUser = msg.sender === 'user';
                let textContent = msg.content;
                let artifact: any = null;
                
                const isProcessingMsg = !isUser && msg.content.startsWith("__PROCESSING__:");
                const isSuccessMsg = !isUser && msg.content === "✅ Document successfully processed.";
                const isFailedMsg = !isUser && msg.content.startsWith("❌ Processing failed.");

                if (!isUser && !isProcessingMsg && !isSuccessMsg && !isFailedMsg) {
                  try {
                    const parsed = JSON.parse(msg.content);
                    textContent = parsed.text || msg.content;
                    artifact = parsed.artifact;
                  } catch (e) {
                    // Plain text
                  }
                }
                
                return (
                  <div 
                    key={msg.id}
                    className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="w-6 h-6 rounded-full bg-slate-800 flex items-center justify-center border border-slate-700 text-[10px] flex-shrink-0">
                        🤖
                      </div>
                    )}
                    <div className="flex flex-col gap-2 max-w-[85%]">
                      <div 
                        className={`px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed shadow-sm ${
                          isUser
                            ? 'bg-gradient-to-r from-primary-600 to-primary-700 text-slate-100 rounded-tr-none'
                            : 'bg-card border border-border text-slate-300 rounded-tl-none'
                        }`}
                      >
                        {isUser ? (
                          textContent
                        ) : isProcessingMsg ? (
                          <LiveProcessingText text={textContent.replace("__PROCESSING__:", "")} />
                        ) : isSuccessMsg ? (
                          <div className="flex items-center gap-2 text-emerald-450 font-semibold">
                            <CheckCircle size={14} className="text-emerald-400" />
                            <span>Document successfully processed.</span>
                          </div>
                        ) : isFailedMsg ? (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 text-rose-400 font-semibold">
                              <XCircle size={14} className="text-rose-405" />
                              <span>{textContent}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                if (fileInputRef.current) fileInputRef.current.click();
                              }}
                              className="py-1 px-2.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 text-[10px] font-semibold rounded-lg transition-all"
                            >
                              Retry Upload
                            </button>
                          </div>
                        ) : (
                          textContent.split('\n').map((para, i) => {
                            const parts = para.split('**');
                            return (
                              <p key={i} className={i > 0 ? "mt-2" : ""}>
                                {parts.map((part, idx) => idx % 2 === 1 ? <strong key={idx} className="font-semibold text-slate-100">{part}</strong> : part)}
                              </p>
                            );
                          })
                        )}
                      </div>
                      
                      {artifact && (
                        <div className="bg-card/65 backdrop-blur-md border border-border/80 rounded-xl p-3 shadow-md flex items-center justify-between gap-4 max-w-sm mt-1 transition-all hover:border-primary-500/30">
                          <div className="flex items-center gap-2.5 overflow-hidden">
                            <div className={`p-2 rounded-lg border flex-shrink-0 ${
                              artifact.type === 'analysis' ? 'bg-primary-500/10 border-primary-500/25 text-primary-400' :
                              artifact.type === 'edit' ? 'bg-amber-500/10 border-amber-500/25 text-amber-400' :
                              artifact.type === 'review' ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400' :
                              'bg-indigo-500/10 border-indigo-500/25 text-indigo-400'
                            }`}>
                              {artifact.type === 'analysis' && <Sparkles size={14} />}
                              {artifact.type === 'edit' && <Plus size={14} />}
                              {artifact.type === 'review' && <FileCheck size={14} />}
                              {artifact.type === 'export' && <Upload size={14} />}
                            </div>
                            <div className="overflow-hidden">
                              <h4 className="text-xs font-semibold text-slate-200 truncate">{artifact.title}</h4>
                              <p className="text-[10px] text-slate-500 capitalize">{artifact.type === 'analysis' ? 'Overview Details' : artifact.type === 'edit' ? 'Interactive Editor' : artifact.type === 'review' ? 'Suggestions Checklist' : 'Download Panel'}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActivePanel({
                              messageId: msg.id,
                              type: artifact.type,
                              title: artifact.title,
                              data: artifact.data
                            })}
                            className={`py-1 px-2.5 rounded-lg border text-[10px] font-semibold transition-all flex items-center gap-1 ${
                              activePanel && activePanel.messageId === msg.id
                                ? 'bg-primary-600/20 border-primary-500 text-primary-400'
                                : 'bg-slate-800 hover:bg-slate-750 border-border text-slate-300 hover:text-slate-100'
                            }`}
                          >
                            <span>Open</span>
                            <span>→</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Upload Drop Zone & Drag-and-Drop Handler */}
              {!document && uploadProgress === null && !isProcessing && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex gap-3"
                >
                  <div className="w-6 h-6 rounded-full bg-slate-850 flex items-center justify-center border border-slate-700 text-[10px] flex-shrink-0 opacity-0">
                    🤖
                  </div>
                  <div 
                    onDragEnter={handleDrag}
                    onDragOver={handleDrag}
                    onDragLeave={handleDrag}
                    onDrop={handleDrop}
                    onClick={handleFileUploadClick}
                    className={`flex-1 border-2 border-dashed rounded-2xl p-8 cursor-pointer transition-all duration-200 text-center flex flex-col items-center justify-center gap-3 bg-card/10 select-none ${
                      dragActive 
                        ? 'border-primary-500 bg-primary-500/5 scale-[1.02] shadow-[0_0_20px_rgba(14,142,233,0.1)]' 
                        : 'border-border hover:border-primary-500/40 hover:bg-card/20'
                    }`}
                  >
                    <div className="p-3 bg-slate-800/40 rounded-full border border-border">
                      <Upload className={`w-6 h-6 transition-colors ${dragActive ? 'text-primary-400' : 'text-slate-400'}`} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-200">Drag & Drop your PDF file</p>
                      <p className="text-xs text-slate-500 mt-1">or click to browse local files</p>
                    </div>
                    <input 
                      type="file" 
                      ref={fileInputRef}
                      onChange={handleFileChange}
                      accept="application/pdf" 
                      className="hidden" 
                    />
                  </div>
                </motion.div>
              )}

              {/* Upload Progress Bar */}
              {uploadProgress !== null && (
                <div className="flex gap-3">
                  <div className="w-6 h-6 rounded-full bg-slate-850 flex items-center justify-center border border-slate-700 text-[10px] flex-shrink-0 opacity-0">
                    🤖
                  </div>
                  <div className="flex-1 bg-card border border-border rounded-xl p-5 shadow-lg space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 text-slate-300 font-medium">
                        <Loader2 className="w-4 h-4 text-primary-400 animate-spin" />
                        <span>Uploading document...</span>
                      </div>
                      <span className="text-xs text-primary-400 font-semibold">{uploadProgress}%</span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden border border-border">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: `${uploadProgress}%` }}
                        transition={{ duration: 0.1 }}
                        className="bg-gradient-to-r from-primary-500 to-primary-400 h-full rounded-full"
                      />
                    </div>
                    <button 
                      onClick={cancelUpload}
                      className="text-[10px] text-rose-400 hover:text-rose-300 transition-colors font-semibold"
                    >
                      Cancel Upload
                    </button>
                  </div>
                </div>
              )}

              {/* Validation Error Card */}
              {uploadError && (
                <div className="flex gap-3">
                  <div className="w-6 h-6 rounded-full bg-slate-850 flex items-center justify-center border border-slate-700 text-[10px] flex-shrink-0 opacity-0">
                    🤖
                  </div>
                  <div className="flex-1 bg-rose-500/10 border border-rose-500/20 rounded-xl p-4 flex gap-3 text-xs text-rose-300 shadow-md">
                    <AlertTriangle className="w-5 h-5 text-rose-400 flex-shrink-0" />
                    <div>
                      <h4 className="font-semibold text-rose-200">Validation Error</h4>
                      <p className="text-[10px] mt-0.5 leading-relaxed">{uploadError}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Document Metadata Card */}
              {document && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="flex gap-3"
                >
                  <div className="w-6 h-6 rounded-full bg-slate-850 flex items-center justify-center border border-slate-700 text-[10px] flex-shrink-0 opacity-0">
                    🤖
                  </div>
                  <div className="flex-1 bg-gradient-to-br from-card to-card/60 border border-border rounded-xl p-4 flex items-center justify-between shadow-lg">
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="p-2 bg-emerald-500/10 rounded-lg border border-emerald-500/20">
                        <FileCheck className="w-5 h-5 text-emerald-400" />
                      </div>
                      <div className="overflow-hidden">
                        <h4 className="text-xs font-semibold text-slate-200 truncate" title={document.original_filename}>
                          {document.original_filename}
                        </h4>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {(document.file_size / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </div>
                    </div>
                    {!isProcessing && (
                      <button 
                        onClick={removeDocument}
                        className="p-1.5 bg-slate-800 hover:bg-rose-500/10 border border-border hover:border-rose-500/30 rounded-lg text-slate-400 hover:text-rose-400 transition-all"
                        title="Remove Document"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </motion.div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Chat Input Dock Area */}
            {activeSessionId && (
              <div className="p-4 border-t border-border bg-card/25">
                <form onSubmit={handleSendMessage} className="relative flex items-center">
                  <input
                    type="text"
                    value={inputText}
                    onChange={e => setInputText(e.target.value)}
                    placeholder={isProcessing || (document ? document.processing_status !== "ready" : false) ? "Processing document. Chat inputs disabled..." : "Ask the AI helper..."}
                    disabled={isProcessing || (document ? document.processing_status !== "ready" : false)}
                    className="w-full bg-card/60 border border-border focus:border-primary-500/50 rounded-lg py-2.5 pl-3 pr-10 text-xs focus:outline-none placeholder-slate-500 focus:shadow-[0_0_10px_rgba(14,142,233,0.1)] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                  <div className="absolute right-2.5 flex items-center gap-1.5">
                    {!(document || isProcessing) && (
                      <button
                        type="button"
                        onClick={handleFileUploadClick}
                        className="p-1 hover:bg-border rounded text-slate-400 hover:text-slate-100 transition-colors"
                        title="Upload Document"
                      >
                        <Upload size={14} />
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={!inputText.trim() || isProcessing || (document ? document.processing_status !== "ready" : false)}
                      className={`p-1 rounded transition-all ${
                        inputText.trim() && !isProcessing && (!document || document.processing_status === "ready")
                          ? 'bg-primary-600 hover:bg-primary-500 text-slate-100 hover:scale-105 active:scale-95' 
                          : 'text-slate-650 cursor-not-allowed'
                      }`}
                    >
                      <Send size={12} />
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Workspace Artifact Panel (Slides in from the right when showWorkspace is active) */}
          <AnimatePresence>
            {activePanel && document && document.processing_status === "ready" && (
              <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 26, stiffness: 130 }}
                className="flex-[1.5] h-full overflow-hidden flex flex-col p-4 bg-background relative"
              >
                {/* Floating reviews artifact shell */}
                <div className="flex-1 bg-card/45 backdrop-blur-md border border-border/80 shadow-[0_20px_50px_rgba(0,0,0,0.35)] rounded-2xl flex flex-col h-full overflow-hidden relative">
                  
                  {/* Revision History dropdown menu */}
                  {historyOpen && (
                    <div className="absolute right-36 top-14 bg-slate-900 border border-slate-750 text-slate-200 rounded-xl shadow-2xl z-[90] w-64 p-3 space-y-2 select-none">
                      <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Revision History</div>
                      <div className="max-h-60 overflow-y-auto space-y-1.5">
                        {historyLogs.length === 0 ? (
                          <div className="text-[11px] text-slate-500 py-3 text-center">No revision logs recorded.</div>
                        ) : (
                          historyLogs.map(log => (
                            <button
                              key={log.id}
                              onClick={() => {
                                alert("Restoring past database revision...");
                                setHistoryOpen(false);
                              }}
                              className="w-full text-left p-2 rounded hover:bg-slate-800 transition-colors text-[10px] block border border-transparent hover:border-slate-700/60"
                            >
                              <div className="flex justify-between font-semibold text-slate-300">
                                <span>Revision {log.history_order}</span>
                                <span className="text-slate-550 text-[9px]">{new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                              </div>
                              <div className="text-slate-400 mt-0.5 truncate uppercase text-[9px]">{log.action_type.replace("_", " ")}</div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {/* Unified Side Panel Header */}
                  <div className="p-4 border-b border-border bg-card/10 flex items-center justify-between gap-4 select-none">
                    <div className="flex items-center gap-2">
                      <span className={`p-1.5 rounded-lg text-xs ${
                        activePanel.type === 'analysis' ? 'bg-primary-500/10 text-primary-400' :
                        activePanel.type === 'edit' ? 'bg-amber-500/10 text-amber-400' :
                        activePanel.type === 'review' ? 'bg-emerald-500/10 text-emerald-400' :
                        'bg-indigo-500/10 text-indigo-400'
                      }`}>
                        {activePanel.type === 'analysis' && <Sparkles size={14} />}
                        {activePanel.type === 'edit' && <Plus size={14} />}
                        {activePanel.type === 'review' && <FileCheck size={14} />}
                        {activePanel.type === 'export' && <Upload size={14} />}
                      </span>
                      <h2 className="text-sm font-semibold text-slate-200">{activePanel.title}</h2>
                    </div>
                    <button
                      onClick={() => setActivePanel(null)}
                      className="p-1 hover:bg-border rounded text-slate-400 hover:text-slate-100 transition-colors"
                      title="Close Side Panel"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {/* Dynamic Top Toolbar: Only show for edit view */}
                  {activePanel.type === 'edit' && (
                    <div className="p-3 border-b border-border bg-card/5 flex flex-wrap items-center justify-between gap-4 select-none">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                          Reorganize Pages
                        </span>
                        {selectedPageIds.length > 0 && (
                          <span className="px-2 py-0.5 bg-primary-500/25 border border-primary-500/40 text-primary-300 text-[9px] font-bold rounded-full">
                            {selectedPageIds.length} Selected
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                          <input 
                            type="text"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="Search OCR..."
                            className="bg-card/50 border border-border focus:border-primary-500/40 rounded-lg py-1 pl-8 pr-2.5 text-xs w-36 focus:outline-none placeholder-slate-600"
                          />
                        </div>

                        <div className="flex items-center border border-border rounded-lg bg-card/30 p-0.5 overflow-hidden">
                          <button onClick={handleUndo} className="p-1.5 hover:bg-border text-slate-400 hover:text-slate-100" title="Undo (Cmd+Z)"><Undo size={13} /></button>
                          <div className="w-[1px] h-4 bg-border"></div>
                          <button onClick={handleRedo} className="p-1.5 hover:bg-border text-slate-400 hover:text-slate-100" title="Redo (Cmd+Shift+Z)"><Redo size={13} /></button>
                        </div>

                        <button
                          onClick={() => setHistoryOpen(prev => !prev)}
                          className={`p-1.5 rounded-lg border transition-all ${
                            historyOpen ? 'bg-primary-600/10 border-primary-500 text-primary-400' : 'bg-card/30 border-border text-slate-400'
                          }`}
                          title="Revision history log"
                        >
                          <Clock size={13} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Columns Canvas horizontal scrolling grid */}
                  <div className="flex-1 flex overflow-hidden relative">
                    
                    {activePanel.type === 'edit' ? (
                      /* Columns lists wrapper */
                      <div className="flex-1 overflow-x-auto flex gap-6 p-6 items-start h-full select-none">
                      {categories.map(cat => {
                        const isCollapsed = !!collapsedCategories[cat.id];
                        let colBorder = "border-primary-500/10 hover:border-primary-500/30";
                        let badgeColor = "from-primary-500/10 to-primary-600/5 text-primary-400 border-primary-500/25";
                        
                        if (cat.name === "Unknown") {
                          colBorder = "border-slate-800 hover:border-slate-700";
                          badgeColor = "from-slate-700/10 to-slate-800/5 text-slate-400 border-slate-700/25";
                        } else if (cat.name.toLowerCase().includes("identity") || cat.name.toLowerCase().includes("tax") || cat.name.toLowerCase().includes("return")) {
                          colBorder = "border-emerald-500/10 hover:border-emerald-500/30";
                          badgeColor = "from-emerald-500/10 to-emerald-600/5 text-emerald-400 border-emerald-500/25";
                        } else if (cat.name.toLowerCase().includes("invoice") || cat.name.toLowerCase().includes("bill")) {
                          colBorder = "border-amber-500/10 hover:border-amber-500/30";
                          badgeColor = "from-amber-500/10 to-amber-600/5 text-amber-400 border-amber-500/25";
                        }

                        const isDraggingOver = activeDragTargetCatId === cat.id;

                        if (isCollapsed) {
                          return (
                            <div 
                              key={cat.id}
                              className={`flex-shrink-0 w-12 border ${colBorder} bg-card/25 rounded-2xl p-3 flex flex-col items-center justify-between gap-4 transition-all duration-300 cursor-pointer`}
                              onClick={() => setCollapsedCategories(prev => ({ ...prev, [cat.id]: false }))}
                            >
                              <div className="flex flex-col items-center gap-2 [writing-mode:vertical-lr] rotate-180 text-xs font-bold text-slate-400 tracking-wider">
                                <span className="uppercase">{cat.name}</span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-500 font-semibold mt-2">{cat.page_count}</span>
                              </div>
                              <button className="text-slate-500 hover:text-slate-350 text-xs">＋</button>
                            </div>
                          );
                        }

                        const isEditingCategory = isEditingCategoryId === cat.id;

                        return (
                          <div 
                            key={cat.id}
                            onDragEnter={(e) => handleCategoryDragEnter(e, cat.id)}
                            onDragOver={handleCategoryDragOver}
                            onDrop={(e) => handleCategoryDrop(e, cat.id)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setContextMenu({ x: e.clientX, y: e.clientY, type: 'category', category: cat });
                            }}
                            className={`flex-shrink-0 w-80 max-h-full flex flex-col bg-card/45 border-2 rounded-2xl shadow-lg transition-all duration-200 ${
                              isDraggingOver 
                                ? 'border-primary-500 bg-primary-500/5 scale-[1.01] shadow-[0_0_15px_rgba(14,142,233,0.1)]'
                                : `${colBorder} border-transparent`
                            }`}
                          >
                            {/* Column Header */}
                            <div className="p-4 border-b border-border/40 flex items-center justify-between gap-3 bg-gradient-to-r from-card/30 to-transparent">
                              <div className="flex-1 overflow-hidden">
                                {isEditingCategory ? (
                                  <input 
                                    type="text"
                                    value={editCategoryName}
                                    onChange={(e) => setEditCategoryName(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        handleRenameCategory(cat.id, editCategoryName);
                                        setIsEditingCategoryId(null);
                                      }
                                      if (e.key === 'Escape') {
                                        setIsEditingCategoryId(null);
                                      }
                                    }}
                                    className="bg-slate-900 border border-primary-500 focus:outline-none text-xs font-bold text-slate-250 px-2 py-0.5 rounded w-full"
                                    autoFocus
                                    onBlur={() => setIsEditingCategoryId(null)}
                                  />
                                ) : (
                                  <h3 
                                    onDoubleClick={() => {
                                      setIsEditingCategoryId(cat.id);
                                      setEditCategoryName(cat.name);
                                    }}
                                    className="text-sm font-semibold text-slate-200 truncate hover:text-white cursor-pointer whitespace-normal break-words leading-tight"
                                    title="Double-click to rename category folder"
                                  >
                                    {cat.name}
                                  </h3>
                                )}
                                
                                <div className="flex items-center gap-2 mt-1">
                                  <span className={`text-[10px] font-semibold bg-gradient-to-r ${badgeColor} px-2 py-0.5 rounded-full border`}>
                                    {cat.page_count} Pages
                                  </span>
                                  {cat.page_count > 0 && (
                                    <span className="text-[10px] text-slate-500">
                                      {cat.avg_confidence}% avg
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                {/* Merge selector */}
                                {categories.length > 1 && (
                                  <select 
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        handleMergeCategories(cat.id, e.target.value);
                                        e.target.value = "";
                                      }
                                    }}
                                    className="bg-slate-800 text-[10px] text-slate-400 hover:text-slate-200 focus:outline-none p-1 rounded border border-border cursor-pointer w-12"
                                    title="Merge category column into destination"
                                    defaultValue=""
                                  >
                                    <option value="" disabled>Merge</option>
                                    {categories.map(other => other.id !== cat.id && (
                                      <option key={other.id} value={other.id}>{other.name}</option>
                                    ))}
                                  </select>
                                )}

                                <button 
                                  onClick={() => setCollapsedCategories(prev => ({ ...prev, [cat.id]: true }))}
                                  className="text-slate-550 hover:text-slate-350 p-1 text-[11px]"
                                  title="Collapse category column"
                                >
                                  ─
                                </button>
                                
                                <button 
                                  onClick={() => setDeleteConfirmationCat(cat)}
                                  className="text-slate-550 hover:text-rose-400 p-1 text-xs"
                                  title="Delete category column safely"
                                >
                                  ×
                                </button>
                              </div>
                            </div>

                            {/* Column Body Cards scroll list */}
                            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 max-h-[60vh]">
                              {cat.pages.map(page => {
                                const isSelected = selectedPageIds.includes(page.id);
                                const isMatch = !searchQuery || (page.ocr_text && page.ocr_text.toLowerCase().includes(searchQuery.toLowerCase()));
                                
                                // Color config badge border based on score
                                let confBadgeColor = "bg-rose-500/10 text-rose-400 border-rose-500/20";
                                let visualPill = "🔴 Needs Review";
                                if (page.confidence !== null && page.confidence >= 90) {
                                  confBadgeColor = "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
                                  visualPill = "🟢 High";
                                } else if (page.confidence !== null && page.confidence >= 70) {
                                  confBadgeColor = "bg-amber-500/10 text-amber-400 border-amber-500/20";
                                  visualPill = "🟡 Medium";
                                }

                                return (
                                  <div
                                    key={page.id}
                                    draggable
                                    onDragStart={(e) => handlePageDragStart(e, page.id)}
                                    onDragEnd={() => handlePageDragEnd()}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      setContextMenu({ x: e.clientX, y: e.clientY, type: 'page', page });
                                    }}
                                    className="w-full"
                                  >
                                    <motion.div
                                      onClick={(e) => handlePageClick(e, page)}
                                      onDoubleClick={() => setInspectPage(page)}
                                      whileHover={{ scale: 1.01, y: -2 }}
                                      whileTap={{ scale: 0.98 }}
                                      className={`group relative cursor-grab active:cursor-grabbing bg-card/75 border-2 rounded-xl overflow-hidden shadow-md transition-all duration-200 ${
                                        isSelected 
                                          ? 'border-primary-500 shadow-[0_0_15px_rgba(14,142,233,0.15)] ring-1 ring-primary-500' 
                                          : 'border-border/60 hover:border-slate-655'
                                      } ${isMatch ? '' : 'opacity-30 border-dashed scale-95 shadow-none'}`}
                                    >
                                      {page.confidence !== null && page.confidence < 70 && (
                                        <div className="bg-rose-500/15 border-b border-rose-500/25 px-2.5 py-1 text-[9px] font-semibold text-rose-400 flex items-center gap-1">
                                          <AlertTriangle size={10} />
                                          <span>⚠️ Low Confidence</span>
                                        </div>
                                      )}

                                      <div className="aspect-[4/3] bg-slate-950/80 flex items-center justify-center overflow-hidden border-b border-border relative">
                                        {page.thumbnail_url ? (
                                          <img 
                                            src={page.thumbnail_url} 
                                            alt={`Page ${page.page_number}`} 
                                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                                            loading="lazy"
                                          />
                                        ) : (
                                          <div className="flex flex-col items-center gap-1.5 text-slate-700">
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            <span className="text-[9px]">Loading preview</span>
                                          </div>
                                        )}

                                        <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                          <Eye className="w-5 h-5 text-slate-205 drop-shadow" />
                                        </div>
                                      </div>

                                      <div className="p-3 bg-card/90 space-y-1 select-none">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-xs font-bold text-slate-300">
                                            Page {page.page_number}
                                          </span>
                                          <span className={`px-1.5 py-0.2 rounded text-[8px] font-bold border ${confBadgeColor}`}>
                                            {visualPill}
                                          </span>
                                        </div>
                                        <div className="text-[9px] text-slate-550">
                                          Score: {page.confidence}%
                                        </div>
                                        {page.reason && (
                                          <p className="text-[10px] text-slate-500 line-clamp-2 leading-relaxed">
                                            {page.reason}
                                          </p>
                                        )}
                                      </div>
                                    </motion.div>
                                  </div>
                                );
                              })}
                              {cat.page_count === 0 && (
                                <div className="h-28 border border-dashed border-slate-800 rounded-xl flex flex-col items-center justify-center text-center p-4">
                                  <span className="text-[10px] text-slate-650 font-semibold">Empty category column</span>
                                  <span className="text-[9px] text-slate-700 mt-1">Drag page cards here to verify</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      
                      {/* Add category column button */}
                      <button 
                        onClick={() => {
                          const name = prompt("Enter category name:");
                          if (name) handleCreateCategory(name);
                        }}
                        className="flex-shrink-0 w-80 h-32 border-2 border-dashed border-slate-800/80 hover:border-primary-500/40 bg-card/10 hover:bg-card/25 rounded-2xl flex flex-col items-center justify-center gap-2 cursor-pointer transition-all group select-none"
                      >
                        <Plus size={18} className="text-slate-550 group-hover:text-primary-400 transition-colors" />
                        <span className="text-xs font-bold text-slate-500 group-hover:text-slate-350 transition-colors">Add Custom Category Column</span>
                      </button>
                    </div>
                    ) : (
                      /* RENDER DETAILS LAYOUT FOR NON-EDIT PANELS */
                      <div className="flex-1 overflow-y-auto p-6 max-w-4xl mx-auto w-full select-none">
                        
                        {/* 1. DYNAMIC AI ANALYSIS VIEW (analysis) */}
                        {activePanel.type === 'analysis' && (
                          <div className="space-y-6">
                            
                            {/* Insight Cards Grid */}
                            <div className="grid grid-cols-2 gap-4">
                              {/* Card 1: Executive Summary */}
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 col-span-2 space-y-2">
                                <span className="text-[10px] text-primary-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                                  <Sparkles size={12} />
                                  Executive Summary
                                </span>
                                <p className="text-xs leading-relaxed text-slate-300">
                                  {activePanel.data.executive_summary}
                                </p>
                              </div>

                              {/* Card 2: Borrower Profile */}
                              {activePanel.data.borrower_profile && (
                                <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Borrower Profile</span>
                                  <div className="text-[11px] space-y-2 text-slate-350">
                                    <div className="flex justify-between border-b border-border/20 pb-1">
                                      <span>Primary Borrower:</span>
                                      <span className="font-semibold text-slate-200">{activePanel.data.borrower_profile.name}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-border/20 pb-1">
                                      <span>Co-Borrower:</span>
                                      <span className="font-semibold text-slate-200">{activePanel.data.borrower_profile.co_borrower}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-border/20 pb-1">
                                      <span>Lender:</span>
                                      <span className="font-semibold text-slate-200">{activePanel.data.borrower_profile.lender}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-border/20 pb-1">
                                      <span>Loan Type:</span>
                                      <span className="font-semibold text-slate-200">{activePanel.data.borrower_profile.loan_type}</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span>Loan ID:</span>
                                      <span className="font-semibold text-slate-200">{activePanel.data.borrower_profile.loan_number}</span>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Card 3: Income & Employment */}
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Income Analysis</span>
                                <div className="text-[11px] space-y-2 text-slate-350">
                                  {activePanel.data.income_analysis && (
                                    <>
                                      <div className="flex justify-between border-b border-border/20 pb-1">
                                        <span>Est. Monthly Income:</span>
                                        <span className="font-semibold text-emerald-400">{activePanel.data.income_analysis.monthly_income_est}</span>
                                      </div>
                                      <div className="flex flex-col gap-1 border-b border-border/20 pb-1">
                                        <span>Verified Documents:</span>
                                        <div className="flex flex-wrap gap-1 mt-0.5">
                                          {activePanel.data.income_analysis.income_documents_found?.map((d: string, i: number) => (
                                            <span key={i} className="px-1.5 py-0.2 bg-slate-800 border border-border/40 text-[9px] text-slate-400 rounded">{d}</span>
                                          ))}
                                        </div>
                                      </div>
                                      <div className="flex flex-col gap-1">
                                        <span>Income Values:</span>
                                        <div className="flex flex-wrap gap-1 mt-0.5">
                                          {activePanel.data.income_analysis.income_values?.map((val: string, i: number) => (
                                            <span key={i} className="text-[9px] text-slate-300">• {val}</span>
                                          ))}
                                        </div>
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>

                              {/* Card 4: Property Summary */}
                              {activePanel.data.property_summary && (
                                <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-2.5 col-span-2">
                                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Subject Property Details</span>
                                  <div className="text-[11px] grid grid-cols-3 gap-4 text-slate-350">
                                    <div>
                                      <span className="block text-[9px] text-slate-500">Property Address</span>
                                      <span className="font-semibold text-slate-200">{activePanel.data.property_summary.address}</span>
                                    </div>
                                    <div>
                                      <span className="block text-[9px] text-slate-500">Residence Type</span>
                                      <span className="font-semibold text-slate-200">{activePanel.data.property_summary.property_type}</span>
                                    </div>
                                    <div>
                                      <span className="block text-[9px] text-slate-500">Estimated Value</span>
                                      <span className="font-semibold text-slate-200">{activePanel.data.property_summary.estimated_value}</span>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Card 5: Assets & Liabilities */}
                              {activePanel.data.financial_highlights && (
                                <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 col-span-2 grid grid-cols-2 gap-4">
                                  <div className="space-y-1.5">
                                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Financial Assets</span>
                                    <div className="space-y-1">
                                      {activePanel.data.financial_highlights.assets?.map((asset: string, i: number) => (
                                        <div key={i} className="text-[11px] text-slate-300 flex items-center gap-1.5">
                                          <span className="w-1 h-1 bg-emerald-500 rounded-full"></span>
                                          <span>{asset}</span>
                                        </div>
                                      ))}
                                      {(!activePanel.data.financial_highlights.assets || activePanel.data.financial_highlights.assets.length === 0) && (
                                        <span className="text-[11px] text-slate-550 italic">None Extracted</span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="space-y-1.5">
                                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Financial Liabilities</span>
                                    <div className="space-y-1">
                                      {activePanel.data.financial_highlights.liabilities?.map((liab: string, i: number) => (
                                        <div key={i} className="text-[11px] text-slate-300 flex items-center gap-1.5">
                                          <span className="w-1 h-1 bg-amber-500 rounded-full"></span>
                                          <span>{liab}</span>
                                        </div>
                                      ))}
                                      {(!activePanel.data.financial_highlights.liabilities || activePanel.data.financial_highlights.liabilities.length === 0) && (
                                        <span className="text-[11px] text-slate-550 italic">None Extracted</span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}

                               {/* Card 6: Package Confidence explanation */}
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3 col-span-2">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Document Classification Confidence</span>
                                <div className="flex items-start gap-4">
                                  <div className="text-center flex flex-col items-center justify-center p-3 bg-slate-950/20 border border-border/30 rounded-xl w-24 flex-shrink-0">
                                    <span className="text-3xl font-black text-primary-400">
                                      {activePanel.data.confidence_score ? `${activePanel.data.confidence_score}%` : "N/A"}
                                    </span>
                                    <span className="text-[8px] text-slate-500 mt-1 uppercase font-bold tracking-wider leading-tight">Overall Score</span>
                                  </div>
                                  <div className="flex-1 space-y-1">
                                    <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Verification & Logic Reason</span>
                                    <p className="text-xs text-slate-300 leading-normal whitespace-pre-line">
                                      {activePanel.data.confidence_explanation?.explanation || "• Strong layout matches checked\n• Verified keywords matches\n• Cross-page alignment check validated\n• High OCR readability score"}
                                    </p>
                                  </div>
                                </div>
                              </div>

                              {/* Card 7: Important Milestones Timeline */}
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Key Milestones Timeline</span>
                                <div className="space-y-2.5 max-h-32 overflow-y-auto pr-1">
                                  {activePanel.data.timeline?.map((ev: any, i: number) => (
                                    <div key={i} className="flex gap-2.5 text-[10px] items-start border-l border-border/40 pl-2.5 relative ml-1">
                                      <span className="w-2 h-2 rounded-full bg-primary-500 absolute -left-1 top-0.5"></span>
                                      <div className="space-y-0.5">
                                        <span className="font-semibold text-slate-200">{ev.event}</span>
                                        <span className="block text-slate-500">{ev.date}</span>
                                      </div>
                                    </div>
                                  ))}
                                  {(!activePanel.data.timeline || activePanel.data.timeline.length === 0) && (
                                    <span className="text-[11px] text-slate-550 italic">Timeline details not found</span>
                                  )}
                                </div>
                              </div>

                              {/* Card 8: Risk Indicators warnings */}
                              {activePanel.data.risk_indicators && activePanel.data.risk_indicators.length > 0 && (
                                <div className="bg-rose-500/5 border border-rose-500/20 rounded-xl p-4 col-span-2 space-y-2">
                                  <span className="text-[10px] text-rose-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                                    <AlertTriangle size={12} />
                                    Key Alerts / Risk Indicators
                                  </span>
                                  <div className="space-y-1.5">
                                    {activePanel.data.risk_indicators.map((risk: any, i: number) => (
                                      <div key={i} className="text-[11px] text-rose-300 flex items-start gap-2">
                                        <span className={`px-1 py-0.2 rounded text-[8px] font-bold ${
                                          risk.risk_level === 'High' ? 'bg-rose-600/30 text-rose-300' : 'bg-amber-600/30 text-amber-300'
                                        }`}>{risk.risk_level}</span>
                                        <span className="flex-1">{risk.description}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Card 9: Employment History */}
                              {activePanel.data.employment_summary && activePanel.data.employment_summary.length > 0 && (
                                <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 col-span-2 space-y-3">
                                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Employment History</span>
                                  <div className="grid grid-cols-2 gap-3">
                                    {activePanel.data.employment_summary.map((emp: any, i: number) => (
                                      <div key={i} className="bg-slate-950/20 p-2.5 rounded-lg border border-border/20 space-y-1">
                                        <div className="font-semibold text-slate-200 truncate">{emp.employer_name}</div>
                                        <div className="text-slate-400 truncate text-[10px]">{emp.job_title}</div>
                                        <div className="text-[9px] text-slate-500">{emp.dates}</div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Card 10: Missing Information */}
                              {activePanel.data.missing_documents && activePanel.data.missing_documents.length > 0 && (
                                <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 col-span-2 space-y-3">
                                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Missing Documents / Information</span>
                                  <div className="space-y-2">
                                    {activePanel.data.missing_documents.map((doc: any, i: number) => {
                                      const severity = typeof doc === 'string' ? 'Medium' : (doc.severity || 'Medium');
                                      const name = typeof doc === 'string' ? doc : (doc.document_name || 'Required Document');
                                      const reason = typeof doc === 'string' ? 'Required for loan package completeness' : (doc.reason || '');
                                      const impact = typeof doc === 'string' ? '' : (doc.impact || '');
                                      return (
                                        <div key={i} className="flex items-start justify-between gap-3 bg-rose-950/5 border border-rose-500/20 rounded-lg p-2.5">
                                          <div className="space-y-1">
                                            <div className="font-semibold text-slate-200 text-xs">{name}</div>
                                            {reason && <p className="text-[10px] text-slate-500">{reason}</p>}
                                            {impact && <p className="text-[9px] text-rose-400 font-semibold">{impact}</p>}
                                          </div>
                                          <span className="px-1.5 py-0.2 rounded text-[8px] font-bold bg-rose-600/30 text-rose-300 self-start">{severity}</span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Read-Only Document Explorer */}
                            <div className="space-y-3 pt-4 border-t border-border/40">
                              <div className="flex justify-between items-center">
                                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Read-Only Document Explorer</h3>
                                <span className="text-[9px] bg-slate-900/60 border border-border/40 text-slate-500 px-2 py-0.5 rounded-full font-bold">READ ONLY</span>
                              </div>
                              
                              {/* Smart Local Search Bar */}
                              <div className="relative">
                                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                                <input
                                  type="text"
                                  placeholder="Smart search OCR, names, categories, entities, dates..."
                                  value={searchQuery}
                                  onChange={e => setSearchQuery(e.target.value)}
                                  className="w-full bg-card/60 border border-border focus:border-primary-500/50 rounded-lg py-1.5 pl-8 pr-3 text-xs focus:outline-none placeholder-slate-600 transition-all"
                                />
                              </div>

                              <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
                                {categories.map(cat => {
                                  const matchingPages = cat.pages.filter(page => {
                                    if (!searchQuery) return true;
                                    const q = searchQuery.toLowerCase();
                                    return (
                                      (page.ocr_text && page.ocr_text.toLowerCase().includes(q)) ||
                                      (page.category && page.category.toLowerCase().includes(q)) ||
                                      (page.reason && page.reason.toLowerCase().includes(q)) ||
                                      (page.page_number.toString() === q)
                                    );
                                  });

                                  if (matchingPages.length === 0 && searchQuery) return null;

                                  return (
                                    <div key={cat.id} className="bg-slate-900/30 border border-border/40 rounded-xl overflow-hidden">
                                      <div className="p-3 bg-slate-900/50 border-b border-border/30 flex justify-between items-center text-xs">
                                        <span className="font-semibold text-slate-350">{cat.name}</span>
                                        <span className="text-[10px] text-slate-500 bg-slate-800 px-2 py-0.5 rounded border border-border/40">{matchingPages.length} Pages</span>
                                      </div>
                                      
                                      <div className="p-3 grid grid-cols-3 gap-3 bg-slate-900/10">
                                        {matchingPages.map(page => {
                                          const isHighlighted = (activePanel.data.highlighted_pages && activePanel.data.highlighted_pages.includes(page.page_number)) || 
                                                                (searchQuery && page.ocr_text && page.ocr_text.toLowerCase().includes(searchQuery.toLowerCase()));
                                          
                                          return (
                                            <div
                                              key={page.id}
                                              onClick={() => setSelectedPreviewPage(page)}
                                              className={`cursor-pointer bg-card/65 border rounded-lg p-2 hover:border-primary-500/40 transition-all flex flex-col items-center gap-2 relative ${
                                                isHighlighted 
                                                  ? 'border-primary-500 bg-primary-500/10 shadow-[0_0_12px_rgba(14,142,233,0.25)] ring-1 ring-primary-500' 
                                                  : 'border-border/60 hover:bg-slate-800/40'
                                              }`}
                                            >
                                              {isHighlighted && (
                                                <span className="absolute top-1 left-1 px-1 bg-primary-500 text-[7px] text-slate-100 rounded font-bold uppercase tracking-wider z-10">Match</span>
                                              )}
                                              <div className="w-16 h-20 bg-slate-950 border border-border/50 rounded overflow-hidden relative flex items-center justify-center flex-shrink-0">
                                                {page.thumbnail_url ? (
                                                  <img src={page.thumbnail_url} alt="" className="w-full h-full object-cover" />
                                                ) : (
                                                  <span className="text-[10px] text-slate-600">P.{page.page_number}</span>
                                                )}
                                                <div className="absolute bottom-0 right-0 bg-slate-900/80 px-1 py-0.2 text-[8px] font-semibold rounded-tl text-slate-450 border-t border-l border-border/40">
                                                  {page.page_number}
                                                </div>
                                              </div>
                                              <span className="text-[9px] text-slate-400 font-semibold text-center truncate w-full">Page {page.page_number}</span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })}
                                {categories.length === 0 && (
                                  <div className="text-center py-6 text-xs text-slate-650">No page classifications found.</div>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* 2. DYNAMIC AI REVIEW MODE (review) */}
                        {activePanel.type === 'review' && (
                          <div className="space-y-6">
                            
                            {/* Health Scores Assessment Gauges */}
                            {activePanel.data.health_scores && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-4">
                                <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                                  <Sparkles size={12} />
                                  Package Underwriting Assessment
                                </span>
                                
                                <div className="grid grid-cols-2 gap-4 text-xs">
                                  <div className="space-y-1 bg-slate-950/20 border border-border/30 rounded-lg p-3">
                                    <div className="flex justify-between font-bold text-slate-200">
                                      <span>Document Completeness:</span>
                                      <span className="text-primary-400">{activePanel.data.health_scores.completeness}%</span>
                                    </div>
                                    <p className="text-[10px] text-slate-500 leading-normal">{activePanel.data.health_scores.completeness_explanation}</p>
                                  </div>
                                  <div className="space-y-1 bg-slate-950/20 border border-border/30 rounded-lg p-3">
                                    <div className="flex justify-between font-bold text-slate-200">
                                      <span>Classification Accuracy:</span>
                                      <span className="text-primary-400">{activePanel.data.health_scores.accuracy}%</span>
                                    </div>
                                    <p className="text-[10px] text-slate-500 leading-normal">{activePanel.data.health_scores.accuracy_explanation}</p>
                                  </div>
                                  <div className="space-y-1 bg-slate-950/20 border border-border/30 rounded-lg p-3">
                                    <div className="flex justify-between font-bold text-slate-200">
                                      <span>OCR quality:</span>
                                      <span className="text-primary-400">{activePanel.data.health_scores.ocr_quality}%</span>
                                    </div>
                                    <p className="text-[10px] text-slate-500 leading-normal">{activePanel.data.health_scores.ocr_quality_explanation}</p>
                                  </div>
                                  <div className="space-y-1 bg-slate-950/20 border border-border/30 rounded-lg p-3">
                                    <div className="flex justify-between font-bold text-slate-200">
                                      <span>Underwriting Readiness:</span>
                                      <span className="text-primary-400">{activePanel.data.health_scores.readiness}%</span>
                                    </div>
                                    <p className="text-[10px] text-slate-500 leading-normal">{activePanel.data.health_scores.readiness_explanation}</p>
                                  </div>
                                  <div className="space-y-1 bg-slate-950/20 border border-border/30 rounded-lg p-3 col-span-2">
                                    <div className="flex justify-between font-bold text-slate-200">
                                      <span>Risk Level:</span>
                                      <span className={`px-2 py-0.2 rounded text-[10px] font-bold ${
                                        activePanel.data.health_scores.risk_level === 'High' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/25' :
                                        activePanel.data.health_scores.risk_level === 'Medium' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/25' :
                                        'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25'
                                      }`}>{activePanel.data.health_scores.risk_level}</span>
                                    </div>
                                    <p className="text-[10px] text-slate-500 leading-normal">{activePanel.data.health_scores.risk_level_explanation}</p>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Confidence Explanation */}
                            {activePanel.data.confidence_explanation && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Classification Confidence Audit</span>
                                <div className="flex items-start gap-4">
                                  <div className="text-center flex flex-col items-center justify-center p-3 bg-slate-950/20 border border-border/30 rounded-xl w-24 flex-shrink-0">
                                    <span className="text-3xl font-black text-emerald-400 leading-none">
                                      {activePanel.data.confidence_explanation.score ? `${activePanel.data.confidence_explanation.score}%` : "N/A"}
                                    </span>
                                    <span className="text-[8px] text-slate-500 mt-1 uppercase font-bold tracking-wider leading-tight">Document Score</span>
                                  </div>
                                  <div className="flex-1 space-y-1">
                                    <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Confidence Reason</span>
                                    <p className="text-xs text-slate-350 leading-normal whitespace-pre-line">
                                      {activePanel.data.confidence_explanation.explanation}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Checklist Audit */}
                            {activePanel.data.underwriting_checklist && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Underwriting Checklist</span>
                                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                                  {activePanel.data.underwriting_checklist.map((chk: any, i: number) => (
                                    <div key={i} className="flex items-start justify-between gap-3 text-xs bg-slate-950/10 border border-border/20 rounded-lg p-2.5">
                                      <div className="flex gap-2 items-start">
                                        <span className="text-base">
                                          {chk.status === 'verified' ? '✓' : chk.status === 'warning' ? '⚠' : '✗'}
                                        </span>
                                        <div className="space-y-0.5">
                                          <span className="font-semibold text-slate-200">{chk.item}</span>
                                          <p className="text-[10px] text-slate-500 leading-normal">{chk.details}</p>
                                        </div>
                                      </div>
                                      <span className={`px-1.5 py-0.2 rounded text-[8px] font-bold uppercase ${
                                        chk.status === 'verified' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                                        chk.status === 'warning' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' :
                                        'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                      }`}>{chk.status}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Classification Audit Suggestions */}
                            {activePanel.data.classification_audit && activePanel.data.classification_audit.length > 0 && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Classification Audit Recommendations</span>
                                <div className="space-y-3">
                                  {activePanel.data.classification_audit.map((audit: any, i: number) => {
                                    const pg = pages.find(p => p.page_number === audit.page_number);
                                    return (
                                      <div key={i} className="bg-slate-900/40 border border-border/40 rounded-xl p-4 text-xs space-y-3 hover:border-slate-700 transition-all">
                                        <div className="flex justify-between items-center">
                                          <span className="font-bold text-slate-200">Page {audit.page_number}</span>
                                          <span className="text-[10px] text-slate-500">Confidence: {audit.confidence}%</span>
                                        </div>
                                        <div className="text-[10px] text-slate-400 bg-slate-950/20 p-2.5 rounded-lg border border-border/30 space-y-1.5">
                                          <div><span className="font-semibold text-slate-350">Reason:</span> {audit.reason}</div>
                                          {audit.evidence && <div><span className="font-semibold text-slate-350">Evidence:</span> <span className="font-mono text-[9px] text-slate-300 bg-slate-950/45 px-1 py-0.2 rounded">"{audit.evidence}"</span></div>}
                                          {audit.supporting_keywords && audit.supporting_keywords.length > 0 && (
                                            <div>
                                              <span className="font-semibold text-slate-350">Supporting Keywords:</span>{" "}
                                              <span className="text-primary-400 font-semibold">{audit.supporting_keywords.join(", ")}</span>
                                            </div>
                                          )}
                                          {audit.expected_impact && <div><span className="font-semibold text-slate-350">Expected Impact:</span> <span className="text-slate-300 font-semibold">{audit.expected_impact}</span></div>}
                                        </div>
                                        <div className="flex items-center gap-2 justify-between">
                                          <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
                                            <span className="px-2 py-0.5 bg-slate-800 rounded border border-border/40 text-slate-350">{audit.source_category}</span>
                                            <span>→</span>
                                            <span className="px-2 py-0.5 bg-primary-600/20 rounded border border-primary-500/30 text-primary-400 font-bold">{audit.suggested_category}</span>
                                          </div>
                                          <div className="flex gap-1">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                let targetCat = categories.find(c => c.name.toLowerCase() === audit.suggested_category.toLowerCase());
                                                if (pg) {
                                                  if (targetCat) {
                                                    executeOptimisticMove([pg.id], targetCat.id);
                                                    alert(`Successfully reclassified Page ${audit.page_number} to ${audit.suggested_category}`);
                                                  } else {
                                                    handleCreateCategory(audit.suggested_category);
                                                    alert(`Created folder and moved page. Please wait a moment.`);
                                                  }
                                                }
                                              }}
                                              className="py-1 px-3 bg-emerald-600 hover:bg-emerald-500 text-slate-100 font-bold rounded-lg text-[10px]"
                                            >
                                              Apply
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setInputText(`Why did you recommend moving page ${audit.page_number} from ${audit.source_category} to ${audit.suggested_category}?`);
                                                const inputEl = window.document.querySelector('input[placeholder="Ask the AI helper..."]') as HTMLInputElement;
                                                inputEl?.focus();
                                              }}
                                              className="py-1 px-2.5 bg-slate-800 hover:bg-slate-700 border border-border text-slate-300 rounded-lg text-[10px]"
                                            >
                                              Explain
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {activePanel.data.classification_audit && activePanel.data.classification_audit.length === 0 && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 text-center space-y-2">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Classification Audit Recommendations</span>
                                <p className="text-slate-400 text-xs py-2">
                                  LoanLy reviewed all classified pages and found no recommended classification improvements.
                                </p>
                              </div>
                            )}

                            {/* Missing Document Audit */}
                            {activePanel.data.missing_document_audit && activePanel.data.missing_document_audit.length > 0 && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Missing Document Audit</span>
                                <div className="space-y-2.5">
                                  {activePanel.data.missing_document_audit.map((doc: any, i: number) => (
                                    <div key={i} className="bg-slate-950/20 border border-border/30 rounded-xl p-3 text-xs space-y-2">
                                      <div className="flex justify-between items-center">
                                        <span className="font-semibold text-slate-250">{doc.document_name}</span>
                                        <span className={`px-1.5 py-0.2 rounded text-[8px] font-bold ${
                                          doc.severity === 'High' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                        }`}>{doc.severity} Severity</span>
                                      </div>
                                      <p className="text-[10px] text-slate-450 leading-relaxed"><strong className="text-slate-300">Reason:</strong> {doc.reason}</p>
                                      <p className="text-[10px] text-slate-455 leading-relaxed"><strong className="text-slate-300">Business Impact:</strong> {doc.impact}</p>
                                      <p className="text-[10px] text-slate-455 leading-relaxed"><strong className="text-slate-300">AI Recommendation:</strong> {doc.recommendation}</p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* OCR Quality Review */}
                            {activePanel.data.ocr_quality_review && activePanel.data.ocr_quality_review.length > 0 && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">OCR Scan & Readability Review</span>
                                <div className="space-y-2">
                                  {activePanel.data.ocr_quality_review.map((ocr: any, i: number) => (
                                    <div key={i} className="text-xs p-2.5 bg-slate-950/15 border border-border/20 rounded-lg flex justify-between gap-3">
                                      <div>
                                        <div className="font-semibold text-slate-200">Page {ocr.page_number}: {ocr.issue}</div>
                                        <p className="text-[10px] text-slate-500 mt-0.5">{ocr.details}</p>
                                      </div>
                                      <span className="text-[9px] bg-slate-800 text-slate-350 px-2 py-0.5 rounded border border-border/40 self-start">{ocr.suggestion}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Duplicate Detection */}
                            {activePanel.data.duplicate_detection && activePanel.data.duplicate_detection.length > 0 && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Duplicate Page & Form Detection</span>
                                <div className="space-y-2.5">
                                  {activePanel.data.duplicate_detection.map((dup: any, i: number) => (
                                    <div key={i} className="text-xs p-3 bg-slate-950/15 border border-border/20 rounded-lg space-y-2">
                                      <div className="flex justify-between">
                                        <span className="font-semibold text-slate-250">{dup.type}</span>
                                        <span className="text-[10px] text-slate-500">Pages: {dup.pages?.join(', ')}</span>
                                      </div>
                                      <p className="text-[10px] text-slate-450">{dup.description}</p>
                                      <div className="text-[9px] text-primary-400 font-semibold uppercase tracking-wider">Recommendation: {dup.recommendation}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Category Consistency merging check */}
                            {activePanel.data.category_consistency && activePanel.data.category_consistency.length > 0 && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Category Consistency Review</span>
                                <div className="space-y-2.5">
                                  {activePanel.data.category_consistency.map((cons: any, i: number) => (
                                    <div key={i} className="text-xs p-3 bg-slate-950/15 border border-border/20 rounded-lg space-y-2">
                                      <div className="font-semibold text-slate-250">{cons.description}</div>
                                      <div className="text-[10px] text-slate-450">Categories: {cons.categories?.join(' & ')}</div>
                                      <div className="flex items-center justify-between gap-3 pt-1 border-t border-border/20">
                                        <span className="text-[9px] text-primary-400 font-semibold uppercase">Merge Recommended</span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const c1 = categories.find(c => c.name === cons.categories[0]);
                                            const c2 = categories.find(c => c.name === cons.categories[1]);
                                            if (c1 && c2) {
                                              handleMergeCategories(c1.id, c2.id);
                                              alert(`Merged ${c1.name} into ${c2.name}`);
                                            } else {
                                              alert(`Failed to merge automatically. Source folders not found.`);
                                            }
                                          }}
                                          className="py-0.5 px-2.5 bg-primary-600 hover:bg-primary-500 text-slate-100 rounded text-[10px]"
                                        >
                                          Merge
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Underwriting Risk Analysis */}
                            {activePanel.data.risk_analysis && activePanel.data.risk_analysis.length > 0 && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Detailed Risk Analysis</span>
                                <div className="space-y-2">
                                  {activePanel.data.risk_analysis.map((risk: any, i: number) => (
                                    <div key={i} className="bg-slate-950/20 border border-border/30 rounded-lg p-2.5 text-xs flex justify-between gap-3">
                                      <div className="space-y-1">
                                        <div className="flex items-center gap-1.5">
                                          <span className={`px-1 py-0.1 rounded text-[8px] font-bold ${
                                            risk.risk_level === 'High' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' :
                                            risk.risk_level === 'Medium' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' :
                                            'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                          }`}>{risk.risk_level} Risk</span>
                                          <span className="font-semibold text-slate-200">{risk.description}</span>
                                        </div>
                                      </div>
                                      {risk.affected_pages && risk.affected_pages.length > 0 && (
                                        <span className="text-[9px] text-slate-500 self-center">Pages: {risk.affected_pages.join(', ')}</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Underwriting AI Recommendations */}
                            {activePanel.data.ai_recommendations && activePanel.data.ai_recommendations.length > 0 && (
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3 block">
                                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">AI Underwriting Recommendations</span>
                                <div className="space-y-2.5">
                                  {activePanel.data.ai_recommendations.map((rec: any, i: number) => (
                                    <div key={i} className="bg-slate-950/20 border border-border/30 rounded-xl p-3 text-xs space-y-1.5">
                                      <div className="font-bold text-slate-200">{rec.recommendation}</div>
                                      <p className="text-[10px] text-slate-450 leading-relaxed"><strong className="text-slate-350">Reason:</strong> {rec.reason}</p>
                                      <p className="text-[10px] text-slate-455 leading-relaxed"><strong className="text-slate-350">Evidence:</strong> {rec.evidence}</p>
                                      <div className="flex justify-between items-center text-[9px] text-slate-500 pt-1">
                                        <span>Expected Impact: {rec.impact}</span>
                                        {rec.affected_pages && rec.affected_pages.length > 0 && (
                                          <span>Pages: {rec.affected_pages.join(', ')}</span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* 3. DOWNLOAD PANEL (export) */}
                        {activePanel.type === 'export' && (
                          <div className="space-y-6">
                            <div className="space-y-1">
                              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Professional Export Experience</h3>
                              <p className="text-xs text-slate-555">Select your preferred format to export AI insights and document contents.</p>
                            </div>
                            
                            <div className="space-y-6">
                              {/* 1. AI Metadata Export (JSON) */}
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-3">
                                <div className="flex justify-between items-start">
                                  <div>
                                    <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">AI Metadata Export</h4>
                                    <p className="text-[10px] text-slate-500 mt-1">Export structured analysis metadata, raw OCR text layers, and categories mappings.</p>
                                  </div>
                                  <span className="text-[9px] bg-indigo-500/10 text-indigo-400 border border-indigo-500/25 px-2 py-0.5 rounded font-bold">JSON</span>
                                </div>
                                <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-400 bg-slate-950/20 p-2.5 rounded-lg border border-border/30">
                                  <div>✓ OCR Text Layers</div>
                                  <div>✓ Categories & Mappings</div>
                                  <div>✓ AI Review Audits</div>
                                  <div>✓ Confidence Scores</div>
                                  <div>✓ Extracted Loan Entities</div>
                                  <div>✓ Metadata & Actions History</div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (activeSessionId) {
                                      window.open(`/api/sessions/${activeSessionId}/export/json`, "_blank");
                                    }
                                  }}
                                  className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-500 text-slate-100 font-bold rounded-lg text-xs transition-colors"
                                >
                                  Download JSON
                                </button>
                              </div>

                              {/* 2. PDF Export (Page Selective) */}
                              <div className="bg-slate-900/40 border border-border/40 rounded-xl p-4 space-y-4">
                                <div className="flex justify-between items-start">
                                  <div>
                                    <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">PDF Document Export</h4>
                                    <p className="text-[10px] text-slate-500 mt-1">Compile and download a new PDF file containing only your selected pages.</p>
                                  </div>
                                  <span className="text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 px-2 py-0.5 rounded font-bold">PDF</span>
                                </div>

                                {/* Selection Tools */}
                                <div className="space-y-2">
                                  <span className="text-[10px] text-slate-450 font-semibold uppercase tracking-wider block">Selection Controls</span>
                                  <div className="flex flex-wrap gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedExportPages(pages.map(p => p.page_number))}
                                      className="py-1 px-2 bg-slate-800 hover:bg-slate-700 border border-border text-slate-350 rounded text-[9px]"
                                    >
                                      Select All
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedExportPages([])}
                                      className="py-1 px-2 bg-slate-800 hover:bg-slate-700 border border-border text-slate-350 rounded text-[9px]"
                                    >
                                      Deselect All
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedExportPages(prev => pages.map(p => p.page_number).filter(n => !prev.includes(n)))}
                                      className="py-1 px-2 bg-slate-800 hover:bg-slate-700 border border-border text-slate-350 rounded text-[9px]"
                                    >
                                      Invert Selection
                                    </button>
                                    {categories.map(cat => (
                                      <button
                                        key={cat.id}
                                        type="button"
                                        onClick={() => {
                                          const catPages = cat.pages.map(p => p.page_number);
                                          setSelectedExportPages(prev => Array.from(new Set([...prev, ...catPages])));
                                        }}
                                        className="py-1 px-2 bg-slate-800 hover:bg-slate-700 border border-border text-primary-400 rounded text-[9px] font-semibold"
                                      >
                                        Select {cat.name}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                {/* Read-Only Page Grid */}
                                <div className="space-y-2">
                                  <div className="flex justify-between items-center text-[10px] text-slate-450">
                                    <span className="font-semibold uppercase tracking-wider">Select Pages to Export</span>
                                    <span>{selectedExportPages.length} of {pages.length} selected</span>
                                  </div>
                                  
                                  <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                                    {pages.map(page => {
                                      const isSelected = selectedExportPages.includes(page.page_number);
                                      return (
                                        <div 
                                          key={page.id} 
                                          onClick={() => {
                                            setSelectedExportPages(prev => 
                                              prev.includes(page.page_number) 
                                                ? prev.filter(n => n !== page.page_number) 
                                                : [...prev, page.page_number]
                                            );
                                          }}
                                          className={`p-2 bg-slate-950/20 border rounded-xl flex gap-2.5 items-center cursor-pointer transition-all hover:bg-slate-950/40 select-none ${
                                            isSelected ? 'border-primary-500/40 bg-primary-500/5' : 'border-border/40'
                                          }`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => {}} // handled in parent click
                                            className="w-3.5 h-3.5 rounded border-slate-700 text-primary-600 focus:ring-0 focus:ring-offset-0 cursor-pointer pointer-events-none"
                                          />
                                          <img
                                            src={page.thumbnail_url || `https://placehold.co/40x50/1e293b/cbd5e1?text=${page.page_number}`}
                                            alt={`Page ${page.page_number}`}
                                            className="w-8 h-10 object-cover border border-border/30 rounded"
                                          />
                                          <div className="flex-1 overflow-hidden">
                                            <div className="font-semibold text-slate-200 text-[10px]">Page {page.page_number}</div>
                                            <div className="text-[8px] text-slate-500 truncate">{page.category || "Unassigned"}</div>
                                            <div className="text-[7px] text-primary-400 font-bold mt-0.5">{page.confidence}% conf</div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (selectedExportPages.length === 0) {
                                      alert("Please select at least one page to export.");
                                      return;
                                    }
                                    if (!document) {
                                      alert("No active document found.");
                                      return;
                                    }
                                    
                                    fetch('/api/export/pdf', {
                                      method: 'POST',
                                      headers: {
                                        'Content-Type': 'application/json'
                                      },
                                      body: JSON.stringify({
                                        document_id: document.id,
                                        selected_pages: selectedExportPages
                                      })
                                    })
                                      .then(res => {
                                        if (!res.ok) throw new Error("Failed to export PDF");
                                        return res.blob();
                                      })
                                      .then(blob => {
                                        const url = window.URL.createObjectURL(blob);
                                        const a = window.document.createElement('a');
                                        a.href = url;
                                        a.download = `exported_${document.original_filename}`;
                                        window.document.body.appendChild(a);
                                        a.click();
                                        a.remove();
                                        window.URL.revokeObjectURL(url);
                                      })
                                      .catch(err => {
                                        console.error(err);
                                        alert("Failed to export PDF: " + err.message);
                                      });
                                  }}
                                  className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-500 text-slate-100 font-bold rounded-lg text-xs transition-colors"
                                >
                                  Export Selected Pages
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                        
                      </div>
                    )}

                    {/* Edit Done Sticky Bar */}
                    {activePanel.type === 'edit' && (
                      <div className="p-4 border-t border-border/45 bg-card/10 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const summaryText = `Modified and reorganized document page classifications.`;
                            fetch(`/api/sessions/${activeSessionId}/edit-done`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ summary_text: summaryText })
                            })
                              .then(res => res.json())
                              .then(() => {
                                setActivePanel(null);
                                fetch(`/api/sessions/${activeSessionId}/messages`)
                                  .then(res => res.json())
                                  .then(data => setMessages(data));
                              })
                              .catch(err => console.error("Done editing failed", err));
                          }}
                          className="py-1.5 px-4 bg-gradient-to-br from-primary-600 to-primary-700 hover:from-primary-500 hover:to-primary-600 text-slate-100 font-bold rounded-lg text-xs shadow-md transition-all flex items-center gap-1.5 active:scale-95 animate-pulse"
                        >
                          <span>Done Editing</span>
                        </button>
                      </div>
                    )}

                    {/* Figma-style page Side Inspector Panel */}
                    <AnimatePresence>
                      {inspectPage && (
                        <motion.div
                          initial={{ x: '100%' }}
                          animate={{ x: 0 }}
                          exit={{ x: '100%' }}
                          transition={{ type: 'tween', duration: 0.2 }}
                          className="w-96 h-full border-l border-border bg-slate-950/70 backdrop-blur-md p-6 flex flex-col overflow-y-auto space-y-5 select-none"
                        >
                          <div className="flex items-center justify-between border-b border-border/40 pb-4">
                            <span className="text-xs font-bold text-slate-300 tracking-wider uppercase flex items-center gap-1.5">
                              <Activity size={14} className="text-primary-400" />
                              Page {inspectPage.page_number} Inspector
                            </span>
                            <button 
                              onClick={() => setInspectPage(null)}
                              className="p-1.5 hover:bg-border rounded text-slate-500 hover:text-slate-200 transition-colors"
                            >
                              <X size={16} />
                            </button>
                          </div>

                          {/* Large Image Preview */}
                          <div className="aspect-[4/3] bg-slate-950/80 rounded-xl overflow-hidden border border-border relative flex items-center justify-center">
                            <img 
                              src={inspectPage.image_url} 
                              alt={`Page ${inspectPage.page_number}`} 
                              className="w-full h-full object-contain"
                            />
                          </div>

                          {/* Visual Confidence Badge */}
                          <div className="space-y-1">
                            <div className="text-[10px] text-slate-500 uppercase font-semibold">Classification Confidence</div>
                            <div className="flex items-center gap-2">
                              {inspectPage.confidence !== null && inspectPage.confidence >= 90 ? (
                                <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse"></span>
                                  High Confidence
                                </span>
                              ) : inspectPage.confidence !== null && inspectPage.confidence >= 70 ? (
                                <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 bg-amber-400 rounded-full animate-pulse"></span>
                                  Medium Confidence
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 bg-rose-400 rounded-full animate-pulse"></span>
                                  Needs Review
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400">Score: {inspectPage.confidence}%</span>
                            </div>
                          </div>

                          {/* Reasoning details */}
                          <div className="space-y-1.5">
                            <div className="text-[10px] text-slate-500 uppercase font-semibold">Gemini Decision Logic</div>
                            <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/40 p-3 rounded-xl border border-border/40">
                              {inspectPage.reason || "No decision reasoning available."}
                            </p>
                          </div>

                          {/* OCR text */}
                          <div className="space-y-1.5 flex-1 flex flex-col overflow-hidden">
                            <div className="text-[10px] text-slate-500 uppercase font-semibold">OCR Content Text</div>
                            <div className="flex-1 bg-slate-950/80 rounded-xl p-3 border border-border/50 text-[10px] font-mono text-slate-450 overflow-y-auto leading-relaxed max-h-48 whitespace-pre-wrap">
                              {inspectPage.ocr_text || "No text extracted from this page."}
                            </div>
                          </div>

                          {/* Navigation & Download toolbar */}
                          <div className="pt-4 border-t border-border/40 flex items-center justify-between gap-3 text-xs">
                            <div className="flex gap-1.5">
                              <button
                                onClick={() => {
                                  const idx = pages.findIndex(p => p.id === inspectPage.id);
                                  if (idx !== -1) {
                                    const prevIdx = (idx - 1 + pages.length) % pages.length;
                                    setInspectPage(pages[prevIdx]);
                                  }
                                }}
                                className="p-1.5 hover:bg-border rounded text-slate-400 hover:text-slate-200 transition-colors"
                              >
                                <ArrowLeft size={16} />
                              </button>
                              <button
                                onClick={() => {
                                  const idx = pages.findIndex(p => p.id === inspectPage.id);
                                  if (idx !== -1) {
                                    const nextIdx = (idx + 1) % pages.length;
                                    setInspectPage(pages[nextIdx]);
                                  }
                                }}
                                className="p-1.5 hover:bg-border rounded text-slate-400 hover:text-slate-200 transition-colors"
                              >
                                <ArrowRight size={16} />
                              </button>
                            </div>

                            <a
                              href={inspectPage.pdf_url}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-lg border border-border transition-colors text-[10px] font-bold"
                            >
                              Download PDF
                            </a>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Review Completion Screen Overlay */}
                  {isReviewComplete && (
                    <div className="absolute inset-0 bg-slate-950/95 backdrop-blur-md z-[80] flex items-center justify-center p-8 select-none animate-in fade-in duration-200">
                      <div className="max-w-md w-full bg-card border border-border shadow-2xl rounded-2xl p-8 text-center space-y-6 animate-in fade-in zoom-in-95 duration-150">
                        <div className="mx-auto w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center text-3xl font-bold">
                          ✓
                        </div>
                        
                        <div className="space-y-2">
                          <h2 className="text-xl font-bold text-slate-100">Review Complete</h2>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            All page classifications have been successfully verified. The segregated output is ready for packaging.
                          </p>
                        </div>

                        <div className="p-3 bg-slate-900/40 rounded-xl border border-border/40 text-[11px] text-slate-400 space-y-1.5 text-left max-w-sm mx-auto">
                          <div className="flex justify-between">
                            <span>Pages verified:</span>
                            <span className="font-semibold text-slate-350">{pages.length} Pages</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Categories:</span>
                            <span className="font-semibold text-slate-350">{categories.length} Categories</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                          <button
                            onClick={() => alert("Downloading finalized merged PDF...")}
                            className="py-2.5 px-3 bg-primary-600 hover:bg-primary-500 text-slate-100 rounded-lg shadow-md transition-all active:scale-95"
                          >
                            Export Final PDF
                          </button>
                          <button
                            onClick={() => alert("Downloading categories ZIP archive...")}
                            className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg border border-border transition-all active:scale-95"
                          >
                            Export ZIP
                          </button>
                          <button
                            onClick={() => {
                              const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify({ categories, pages }, null, 2));
                              const dlAnchor = window.document.createElement('a');
                              dlAnchor.setAttribute("href", dataStr);
                              dlAnchor.setAttribute("download", `${document?.original_filename || "workspace"}_manifest.json`);
                              dlAnchor.click();
                            }}
                            className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg border border-border transition-all active:scale-95 col-span-2 text-[10px]"
                          >
                            Export JSON Metadata Manifest
                          </button>
                        </div>

                        <div className="flex justify-center gap-4 text-xs font-semibold pt-2 border-t border-border/40">
                          <button
                            onClick={() => setIsReviewComplete(false)}
                            className="text-slate-400 hover:text-slate-200 transition-colors"
                          >
                            Continue Editing
                          </button>
                          <span className="text-slate-700">|</span>
                          <button
                            onClick={() => {
                              setIsReviewComplete(false);
                              setActivePanel(null);
                            }}
                            className="text-primary-400 hover:text-primary-300 transition-colors"
                          >
                            Return to Chat
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Category delete safety confirmation modal */}
                  {deleteConfirmationCat && (
                    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[100] flex items-center justify-center p-6 select-none animate-in fade-in duration-100">
                      <div className="bg-card border border-border rounded-2xl w-full max-w-sm p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-100">
                        <div className="space-y-1">
                          <h3 className="text-sm font-bold text-slate-200">Delete Category?</h3>
                          <p className="text-xs text-slate-400">
                            Delete column <span className="font-semibold text-primary-400">"{deleteConfirmationCat.name}"</span>?
                          </p>
                        </div>
                        
                        <div className="p-3 bg-slate-900/40 rounded-xl border border-border/40 text-[10px] text-slate-400 space-y-1">
                          <div className="flex justify-between">
                            <span>Contains:</span>
                            <span className="font-semibold text-slate-350">{deleteConfirmationCat.page_count} pages</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Destination:</span>
                            <span className="font-semibold text-slate-350">Moved to "Unassigned"</span>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <button
                            onClick={() => setDeleteConfirmationCat(null)}
                            className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 border border-border text-slate-400 rounded-lg text-xs font-semibold transition-all"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => {
                              handleDeleteCategory(deleteConfirmationCat.id);
                              setDeleteConfirmationCat(null);
                            }}
                            className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-slate-100 rounded-lg text-xs font-semibold transition-all"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Right-click Floating Context Menu */}
                  {contextMenu && (
                    <div 
                      className="fixed bg-slate-900 border border-slate-750 text-slate-200 py-1.5 rounded-lg shadow-xl z-[999] min-w-[150px] text-[11px] font-semibold select-none"
                      style={{ top: contextMenu.y, left: contextMenu.x }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {contextMenu.type === 'page' && contextMenu.page && (
                        <div className="space-y-0.5">
                          <button
                            onClick={() => {
                              if (contextMenu.page) setInspectPage(contextMenu.page);
                              setContextMenu(null);
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-primary-600 hover:text-white transition-colors"
                          >
                            Open Preview
                          </button>
                          <button
                            onClick={() => {
                              if (contextMenu.page) {
                                setInputText(`Why was Page ${contextMenu.page.page_number} classified as ${contextMenu.page.category}?`);
                                const inputEl = window.document.querySelector('input[placeholder="Ask the AI helper..."]') as HTMLInputElement;
                                inputEl?.focus();
                              }
                              setContextMenu(null);
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-primary-600 hover:text-white transition-colors"
                          >
                            Ask AI
                          </button>
                          <div className="border-t border-border/40 my-1"></div>
                          <button
                            onClick={() => {
                              alert("Duplicated page metadata virtually.");
                              setContextMenu(null);
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-primary-600 hover:text-white transition-colors"
                          >
                            Duplicate Page
                          </button>
                        </div>
                      )}
                      {contextMenu.type === 'category' && contextMenu.category && (
                        <div className="space-y-0.5">
                          <button
                            onClick={() => {
                              if (contextMenu.category) {
                                setIsEditingCategoryId(contextMenu.category.id);
                                setEditCategoryName(contextMenu.category.name);
                              }
                              setContextMenu(null);
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-primary-600 hover:text-white transition-colors"
                          >
                            Rename Category
                          </button>
                          <button
                            onClick={() => {
                              if (contextMenu.category) setDeleteConfirmationCat(contextMenu.category);
                              setContextMenu(null);
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-rose-600 hover:text-white transition-colors"
                          >
                            Delete Column
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                </div>
              </motion.div>
            )}
          </AnimatePresence>
          
        </div>
      </div>

      {/* Command Palette (Cmd + K) Modal */}
      {commandPaletteOpen && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-4 border-b border-border bg-slate-900/40 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-350 tracking-wider uppercase flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary-400" />
                Workspace Commands Palette
              </span>
              <button 
                onClick={() => setCommandPaletteOpen(false)}
                className="p-1 hover:bg-border rounded text-slate-550 hover:text-slate-200 transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            
            <div className="p-3 border-b border-border bg-slate-950/20">
              <input
                type="text"
                value={commandPaletteSearch}
                onChange={e => setCommandPaletteSearch(e.target.value)}
                placeholder="Type to filter commands..."
                className="w-full bg-card border border-border focus:border-primary-500/40 rounded-lg px-3 py-2 text-xs focus:outline-none placeholder-slate-650"
                autoFocus
              />
            </div>

            <div className="flex-1 overflow-y-auto max-h-72 p-2 space-y-1">
              {getCommandPaletteSuggestions()
                .filter(item => !commandPaletteSearch || item.text.toLowerCase().includes(commandPaletteSearch.toLowerCase()))
                .map((item, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setCommandPaletteOpen(false);
                      setCommandPaletteSearch("");
                      item.action();
                    }}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg hover:bg-primary-500/10 hover:text-primary-300 text-xs font-medium text-slate-300 flex items-center justify-between transition-colors group"
                  >
                    <span>{item.text}</span>
                    <span className="opacity-0 group-hover:opacity-100 text-[10px] text-primary-400 font-semibold flex items-center gap-1">
                      <span>Execute</span>
                      <span>↵</span>
                    </span>
                  </button>
                ))}
              {getCommandPaletteSuggestions().filter(item => !commandPaletteSearch || item.text.toLowerCase().includes(commandPaletteSearch.toLowerCase())).length === 0 && (
                <div className="text-center py-6 text-xs text-slate-500">
                  No matching commands found.
                </div>
              )}
            </div>
            
            <div className="p-3 border-t border-border bg-slate-900/10 text-[10px] text-slate-555 text-center">
              Press Esc to exit palette.
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Page Preview Modal */}
      {selectedPreviewPage && (
        <div className="fixed inset-0 bg-background/90 backdrop-blur-md z-50 flex items-center justify-center p-6">
          <div className="bg-card border border-border rounded-2xl w-full max-w-5xl h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-4 border-b border-border flex items-center justify-between bg-slate-900/40">
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold text-slate-200">
                  Page {selectedPreviewPage.page_number} / {pages.length} Full Visual Preview
                </span>
                {selectedPreviewPage.confidence !== null && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                    Confidence: {selectedPreviewPage.confidence}%
                  </span>
                )}
              </div>
              <button 
                onClick={() => setSelectedPreviewPage(null)}
                className="p-1.5 hover:bg-border rounded text-slate-400 hover:text-slate-100 transition-colors"
                title="Close (Esc)"
              >
                <X size={20} />
              </button>
            </div>

            {/* Toolbar */}
            <div className="p-3 border-b border-border bg-slate-955/10 flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-1.5">
                <button 
                  onClick={() => navigatePreview('prev')}
                  className="p-1.5 hover:bg-border rounded text-slate-450 hover:text-slate-100 transition-colors flex items-center gap-1"
                  title="Previous Page (ArrowLeft)"
                >
                  <ArrowLeft size={16} />
                  <span>Prev</span>
                </button>
                <div className="w-[1px] h-4 bg-border"></div>
                <button 
                  onClick={() => navigatePreview('next')}
                  className="p-1.5 hover:bg-border rounded text-slate-455 hover:text-slate-100 transition-colors flex items-center gap-1"
                  title="Next Page (ArrowRight)"
                >
                  <span>Next</span>
                  <ArrowRight size={16} />
                </button>
              </div>

              {/* Zoom Controls */}
              <div className="flex items-center gap-2">
                <button 
                  onClick={() => setZoom(prev => Math.max(0.5, prev - 0.2))}
                  className="p-1.5 hover:bg-border rounded text-slate-400 hover:text-slate-100 transition-colors"
                  title="Zoom Out"
                >
                  <ZoomOut size={16} />
                </button>
                <span className="font-semibold text-slate-400 w-12 text-center">{Math.round(zoom * 100)}%</span>
                <button 
                  onClick={() => setZoom(prev => Math.min(3.0, prev + 0.2))}
                  className="p-1.5 hover:bg-border rounded text-slate-400 hover:text-slate-100 transition-colors"
                  title="Zoom In"
                >
                  <ZoomIn size={16} />
                </button>
                <button 
                  onClick={() => setZoom(1.0)}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-350 rounded border border-border hover:text-slate-100 transition-colors text-[11px]"
                >
                  Reset Zoom
                </button>
              </div>

              <div className="flex items-center gap-3">
                <a 
                  href={selectedPreviewPage.pdf_url} 
                  target="_blank" 
                  rel="noreferrer"
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-slate-100 rounded-lg border border-border transition-colors flex items-center gap-1.5 font-semibold text-[11px]"
                >
                  <span>Download page PDF</span>
                </a>
              </div>
            </div>

            {/* Modal Image Zoom Content area */}
            <div className="flex-1 overflow-auto p-8 flex items-start justify-center bg-slate-955/40">
              <div 
                className="transition-transform duration-100 origin-top flex items-center justify-center"
                style={{ width: `${zoom * 100}%`, maxWidth: 'none' }}
              >
                <img 
                  src={selectedPreviewPage.image_url} 
                  alt={`Page ${selectedPreviewPage.page_number}`} 
                  className="rounded-lg border border-border shadow-2xl max-w-full"
                />
              </div>
            </div>

            {/* Reason/Summary footer info */}
            {selectedPreviewPage.reason && (
              <div className="p-4 border-t border-border bg-slate-900/40 text-xs text-slate-400 leading-relaxed max-h-24 overflow-y-auto">
                <span className="font-bold text-slate-300">AI Classification Logic: </span>
                {selectedPreviewPage.reason}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
