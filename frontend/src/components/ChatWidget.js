import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { ChatCircle, X, PaperPlaneRight, MagnifyingGlass, ArrowLeft, Users, Robot, Paperclip, FileText, DownloadSimple } from '@phosphor-icons/react';

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const ROLES = ['Admin', 'Manager', 'Supervisor', 'Planner', 'Engineer', 'Technician'];

export default function ChatWidget() {
  const { user, api } = useAuth();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('threads'); // 'threads' | 'contacts' | 'chat'
  const [threads, setThreads] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [activeThread, setActiveThread] = useState(null); // { thread_id, display_name, to_user?, to_role? }
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [unread, setUnread] = useState(0);
  const [search, setSearch] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [sending, setSending] = useState(false);
  const [mentionQuery, setMentionQuery] = useState(null); // {query, start}
  const [attachedFile, setAttachedFile] = useState(null); // {file_id, file_name, file_type}
  const [uploadingFile, setUploadingFile] = useState(false);
  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);

  const me = (user?.email || '').toLowerCase();

  const loadUnread = useCallback(async () => {
    if (!user) return;
    try { const { data } = await api.get('/api/chat/unread-count'); setUnread(data.unread || 0); } catch (e) { /* silent */ }
  }, [api, user]);

  const loadThreads = useCallback(async () => {
    try { const { data } = await api.get('/api/chat/threads'); setThreads(data || []); } catch (e) { console.warn('threads load failed', e); }
  }, [api]);

  const loadContacts = useCallback(async () => {
    try { const { data } = await api.get('/api/chat/contacts'); setContacts(data || []); } catch (e) { console.warn('contacts load failed', e); }
  }, [api]);

  const loadMessages = useCallback(async (threadId) => {
    try {
      const { data } = await api.get(`/api/chat/thread/${encodeURIComponent(threadId)}/messages`);
      setMessages(data || []);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      loadUnread();
      loadThreads();
    } catch (e) { console.warn('messages load failed', e); }
  }, [api, loadUnread, loadThreads]);

  // Poll every 15s (websocket would push, but polling is the fallback)
  useEffect(() => {
    if (!user) return;
    loadUnread();
    loadThreads();
    const i = setInterval(() => { loadUnread(); if (open && view === 'threads') loadThreads(); if (open && view === 'chat' && activeThread) loadMessages(activeThread.thread_id); }, 15000);
    return () => clearInterval(i);
  }, [user, open, view, activeThread, loadUnread, loadThreads, loadMessages]);

  // Listen for WS chat_message events via a global custom event (dispatched from useNotificationWebSocket)
  useEffect(() => {
    const handler = () => { loadUnread(); if (open && view === 'threads') loadThreads(); if (open && view === 'chat' && activeThread) loadMessages(activeThread.thread_id); };
    window.addEventListener('cmms:chat_message', handler);
    return () => window.removeEventListener('cmms:chat_message', handler);
  }, [open, view, activeThread, loadUnread, loadThreads, loadMessages]);

  const openThread = (thread) => {
    setActiveThread(thread);
    setView('chat');
    loadMessages(thread.thread_id);
  };

  const startDirectChat = (contact) => {
    const otherEmail = contact.email.toLowerCase();
    const thread_id = [me, otherEmail].sort().join('::');
    openThread({ thread_id, display_name: contact.email, to_user: otherEmail });
  };

  const startRoleChat = (role) => {
    const thread_id = `role::${role.toLowerCase()}`;
    openThread({ thread_id, display_name: `#${role}`, to_role: role });
  };

  const send = async () => {
    if ((!draft.trim() && !attachedFile) || !activeThread) return;
    setSending(true);
    try {
      const base = activeThread.to_role
        ? { to_role: activeThread.to_role }
        : { to_user: activeThread.to_user };
      const payload = { ...base, body: draft.trim() || (attachedFile ? `📎 ${attachedFile.file_name}` : '') };
      if (attachedFile) {
        payload.file_id = attachedFile.file_id;
        payload.file_name = attachedFile.file_name;
        payload.file_type = attachedFile.file_type;
      }
      await api.post('/api/chat/send', payload);
      setDraft('');
      setAttachedFile(null);
      await loadMessages(activeThread.thread_id);
    } catch (e) {
      console.warn('send failed', e);
    } finally { setSending(false); }
  };

  const handleAttach = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { alert('Max 25 MB'); return; }
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('resource_type', 'chat');
      fd.append('resource_id', activeThread?.thread_id || 'chat');
      const { data } = await api.post('/api/files/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setAttachedFile({ file_id: data.file_id, file_name: data.original_filename || file.name, file_type: file.type });
    } catch (err) {
      console.warn('attach failed', err);
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDraftChange = (e) => {
    const v = e.target.value;
    setDraft(v);
    // Detect @ at cursor position for mention autocomplete
    const cursor = e.target.selectionStart;
    const before = v.slice(0, cursor);
    const m = before.match(/@([\w@.\-+]*)$/);
    if (m) setMentionQuery({ query: m[1].toLowerCase(), start: cursor - m[1].length - 1 });
    else setMentionQuery(null);
  };

  const insertMention = (target) => {
    if (!mentionQuery) return;
    const before = draft.slice(0, mentionQuery.start);
    const after = draft.slice(mentionQuery.start + 1 + mentionQuery.query.length);
    setDraft(`${before}@${target} ${after}`);
    setMentionQuery(null);
  };

  const runGlobalSearch = useCallback(async () => {
    if (!globalSearch || globalSearch.length < 2) { setSearchResults(null); return; }
    try {
      const { data } = await api.get(`/api/chat/search?q=${encodeURIComponent(globalSearch)}`);
      setSearchResults(data);
    } catch (e) { console.warn('search failed', e); }
  }, [api, globalSearch]);

  useEffect(() => {
    const id = setTimeout(() => { if (view === 'threads') runGlobalSearch(); }, 300);
    return () => clearTimeout(id);
  }, [globalSearch, view, runGlobalSearch]);

  if (!user) return null;

  const filteredContacts = contacts.filter((c) =>
    !search || c.email.toLowerCase().includes(search.toLowerCase()) ||
    (c.first_name || '').toLowerCase().includes(search.toLowerCase()) ||
    (c.role || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      {/* Floating button */}
      <button
        onClick={() => setOpen(!open)}
        className="fixed bottom-6 right-6 z-40 w-14 h-14 bg-yellow-400 text-black hover:bg-yellow-300 transition-all shadow-lg flex items-center justify-center"
        data-testid="chat-toggle-btn"
        aria-label="Open chat"
      >
        {open ? <X size={22} weight="bold" /> : <ChatCircle size={22} weight="bold" />}
        {!open && unread > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold w-5 h-5 flex items-center justify-center" data-testid="chat-unread-badge">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {/* Chat panel */}
      {open && (
        <div className="fixed bottom-24 right-6 z-40 w-96 h-[560px] bg-zinc-900 border border-zinc-800 shadow-2xl flex flex-col" data-testid="chat-panel">
          {/* Header */}
          <div className="px-4 py-3 border-b border-zinc-800 bg-zinc-950 flex items-center justify-between">
            <div className="flex items-center gap-2">
              {view === 'chat' && (
                <button onClick={() => { setView('threads'); setActiveThread(null); loadThreads(); }} className="text-zinc-400 hover:text-yellow-400" data-testid="chat-back-btn">
                  <ArrowLeft size={16} />
                </button>
              )}
              <h3 className="text-sm font-semibold uppercase tracking-wider text-yellow-400">
                {view === 'chat' && activeThread ? activeThread.display_name : view === 'contacts' ? 'New Chat' : 'Daxili Söhbət'}
              </h3>
            </div>
            <div className="flex items-center gap-1">
              {view === 'threads' && (
                <button onClick={() => { setView('contacts'); loadContacts(); }} className="p-1.5 text-zinc-400 hover:text-yellow-400" title="New chat" data-testid="chat-new-btn">
                  <Users size={16} />
                </button>
              )}
              <button onClick={() => setOpen(false)} className="p-1.5 text-zinc-400 hover:text-yellow-400">
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto">
            {/* Threads list */}
            {view === 'threads' && (
              <div data-testid="chat-threads-list">
                <div className="p-3 border-b border-zinc-800 sticky top-0 bg-zinc-900">
                  <div className="relative">
                    <MagnifyingGlass size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={globalSearch}
                      onChange={(e) => setGlobalSearch(e.target.value)}
                      className="input-field w-full pl-9 text-sm"
                      data-testid="chat-global-search"
                    />
                  </div>
                </div>
                {searchResults !== null ? (
                  <div data-testid="chat-search-results">
                    {searchResults.length === 0 ? (
                      <p className="p-4 text-center text-xs text-zinc-500">No matches for &quot;{globalSearch}&quot;</p>
                    ) : (
                      searchResults.map((m) => (
                        <button
                          key={m.message_id}
                          onClick={() => openThread({ thread_id: m.thread_id, display_name: m.from_user, to_user: m.from_user !== me ? m.from_user : (m.to_user || me), to_role: m.to_role })}
                          className="w-full text-left p-3 border-b border-zinc-800 hover:bg-zinc-800 transition-colors"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold uppercase tracking-wider text-yellow-400">{m.from_user}</span>
                            <span className="text-[10px] text-zinc-500 font-mono">{formatTime(m.created_at)}</span>
                          </div>
                          <p className="text-xs text-zinc-300 truncate mt-1">{m.body}</p>
                        </button>
                      ))
                    )}
                  </div>
                ) : threads.length === 0 ? (
                  <p className="p-6 text-center text-xs text-zinc-500">Hələ söhbət yoxdur. Yeni söhbət başlamaq üçün yuxarıdakı <Users size={12} className="inline" /> klikləyin.</p>
                ) : (
                  threads.map((t) => (
                    <button
                      key={t.thread_id}
                      onClick={() => openThread(t)}
                      className="w-full text-left p-3 border-b border-zinc-800 hover:bg-zinc-800 transition-colors flex items-start gap-3"
                      data-testid={`chat-thread-${t.thread_id}`}
                    >
                      <div className="w-9 h-9 flex items-center justify-center text-xs font-bold uppercase" style={{ backgroundColor: t.to_role ? '#facc15' : '#3f3f46', color: t.to_role ? '#000' : '#facc15' }}>
                        {t.to_role ? '#' : (t.display_name || '?')[0]}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium truncate">{t.display_name}</span>
                          <span className="text-[10px] text-zinc-500 shrink-0 font-mono">{formatTime(t.last_at)}</span>
                        </div>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">
                          {t.last_from === me ? 'You: ' : ''}{t.last_message}
                        </p>
                      </div>
                      {t.unread_count > 0 && (
                        <span className="bg-yellow-400 text-black text-[10px] font-bold px-1.5 py-0.5">{t.unread_count}</span>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}

            {/* Contacts / new chat */}
            {view === 'contacts' && (
              <div data-testid="chat-contacts-list">
                <div className="p-3 border-b border-zinc-800 sticky top-0 bg-zinc-900">
                  <div className="relative">
                    <MagnifyingGlass size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="input-field w-full pl-9 text-sm"
                      data-testid="chat-search-input"
                    />
                  </div>
                </div>
                <div className="p-3 border-b border-zinc-800">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500 mb-2">Broadcast to role</p>
                  <div className="flex flex-wrap gap-1">
                    {ROLES.map((r) => (
                      <button key={r} onClick={() => startRoleChat(r)} className="px-2 py-1 text-xs bg-zinc-800 hover:bg-yellow-400 hover:text-black transition-colors" data-testid={`chat-role-${r}`}>
                        #{r}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="px-3 pt-2 text-[10px] uppercase tracking-wider text-zinc-500">Direct messages</p>
                  {filteredContacts.length === 0 ? (
                    <p className="p-4 text-xs text-zinc-500 text-center">No users found</p>
                  ) : (
                    filteredContacts.map((c) => (
                      <button
                        key={c.email}
                        onClick={() => startDirectChat(c)}
                        className="w-full text-left p-3 border-b border-zinc-800 hover:bg-zinc-800 transition-colors flex items-center gap-3"
                        data-testid={`chat-contact-${c.email}`}
                      >
                        <div className="w-8 h-8 bg-zinc-800 flex items-center justify-center text-xs font-bold uppercase text-yellow-400">
                          {(c.first_name || c.email)[0]}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm truncate">{c.first_name || c.last_name ? `${c.first_name || ''} ${c.last_name || ''}`.trim() : c.email}</p>
                          <p className="text-[10px] text-zinc-500 truncate">{c.email} · {c.role}</p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Chat view */}
            {view === 'chat' && (
              <div className="p-3 space-y-2" data-testid="chat-messages-list">
                {messages.length === 0 ? (
                  <p className="text-xs text-zinc-500 text-center py-8">Hələ mesaj yoxdur. İlk mesajı yazın.</p>
                ) : (
                  messages.map((m) => {
                    const fromMe = m.from_user === me;
                    const isSystem = m.is_system || m.from_user === 'system@cmms';
                    return (
                      <div key={m.message_id} className={`flex ${fromMe ? 'justify-end' : 'justify-start'}`} data-testid={`chat-msg-${m.message_id}`}>
                        <div className={`max-w-[80%] px-3 py-2 ${
                          isSystem ? 'bg-zinc-800 border-l-2 border-yellow-400' :
                          fromMe ? 'bg-yellow-400 text-black' : 'bg-zinc-800 text-zinc-100'
                        }`}>
                          {!fromMe && !isSystem && (
                            <p className="text-[10px] font-semibold uppercase tracking-wider opacity-70 mb-1">{m.from_user}</p>
                          )}
                          {isSystem && (
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-yellow-400 mb-1 flex items-center gap-1"><Robot size={12} /> System</p>
                          )}
                          <p className="text-sm break-words whitespace-pre-wrap">{m.body}</p>
                          {m.file_id && (
                            <a
                              href={`${process.env.REACT_APP_BACKEND_URL || ''}/api/files/download/${m.file_id}`}
                              target="_blank" rel="noreferrer"
                              className={`mt-2 px-2 py-1 inline-flex items-center gap-2 text-xs ${fromMe ? 'bg-black/20 text-black' : 'bg-zinc-900 text-yellow-400'} hover:underline`}
                              data-testid={`chat-file-${m.message_id}`}
                            >
                              <FileText size={14} /> {m.file_name || 'attachment'} <DownloadSimple size={12} />
                            </a>
                          )}
                          {m.related_resource_type && (
                            <p className="text-[10px] mt-1 opacity-70 font-mono">→ {m.related_resource_type}: {m.related_resource_id}</p>
                          )}
                          {m.mentions?.length > 0 && (
                            <p className="text-[10px] mt-1 opacity-70">@{m.mentions.join(' @')}</p>
                          )}
                          <p className="text-[10px] mt-1 opacity-60 font-mono">{formatTime(m.created_at)}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          {/* Composer */}
          {view === 'chat' && activeThread && (
            <div className="border-t border-zinc-800 p-3 relative" data-testid="chat-composer">
              {/* Mention dropdown */}
              {mentionQuery && (
                <div className="absolute bottom-full left-3 right-3 mb-1 bg-zinc-950 border border-zinc-800 max-h-40 overflow-y-auto shadow-xl" data-testid="chat-mention-dropdown">
                  {ROLES.filter((r) => !mentionQuery.query || r.toLowerCase().startsWith(mentionQuery.query)).map((r) => (
                    <button key={`role-${r}`} onClick={() => insertMention(r)} className="w-full text-left px-3 py-1.5 text-xs hover:bg-zinc-800 flex items-center gap-2" data-testid={`chat-mention-role-${r}`}>
                      <span className="text-yellow-400">#</span>{r} <span className="text-zinc-500">(role)</span>
                    </button>
                  ))}
                  {contacts.filter((c) => !mentionQuery.query || c.email.toLowerCase().startsWith(mentionQuery.query)).slice(0, 8).map((c) => (
                    <button key={c.email} onClick={() => insertMention(c.email)} className="w-full text-left px-3 py-1.5 text-xs hover:bg-zinc-800 truncate" data-testid={`chat-mention-user-${c.email}`}>
                      <span className="text-yellow-400">@</span>{c.email}
                    </button>
                  ))}
                </div>
              )}
              {/* Attached file preview */}
              {attachedFile && (
                <div className="mb-2 px-2 py-1.5 bg-zinc-800 text-xs flex items-center gap-2" data-testid="chat-attachment-preview">
                  <FileText size={14} className="text-yellow-400 shrink-0" />
                  <span className="truncate flex-1">{attachedFile.file_name}</span>
                  <button onClick={() => setAttachedFile(null)} className="text-zinc-500 hover:text-red-400" data-testid="chat-remove-attachment"><X size={12} /></button>
                </div>
              )}
              <div className="flex gap-2">
                <input ref={fileInputRef} type="file" onChange={handleAttach} className="hidden" data-testid="chat-file-input" />
                <button onClick={() => fileInputRef.current?.click()} disabled={uploadingFile} className="p-2 text-zinc-400 hover:text-yellow-400 disabled:opacity-50" title="Attach file" data-testid="chat-attach-btn">
                  <Paperclip size={16} />
                </button>
                <input
                  type="text"
                  value={draft}
                  onChange={handleDraftChange}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !mentionQuery) { e.preventDefault(); send(); } if (e.key === 'Escape') setMentionQuery(null); }}
                  className="input-field flex-1 text-sm"
                  data-testid="chat-draft-input"
                />
                <button onClick={send} disabled={(!draft.trim() && !attachedFile) || sending} className="btn-primary px-3" data-testid="chat-send-btn">
                  <PaperPlaneRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
