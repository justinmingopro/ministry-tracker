import React, { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from './supabaseClient';
import {
  Search, Plus, ChevronLeft, BookOpen, MapPin, Phone,
  User, Calendar, Tag, Edit2, Trash2, X, Sun, Moon,
  Filter, ChevronDown, AlertCircle, Download, Upload, Sparkles, LogOut, History, FileText,
  Link2, ExternalLink, Paperclip, Image as ImageIcon, Presentation, Globe
} from 'lucide-react';
import RichNoteEditor from './RichNoteEditor';
import { formatAnswer } from './formatAnswer';
import './App.css';

// Attaches the current Supabase session's access token so server-side API
// routes can verify the caller is logged in (checked in api/search.js and
// api/calendar-push.js) — the anon key alone won't be enough now that RLS is on.
async function authHeader() {
  let { data } = await supabase.auth.getSession();
  // If the session sat idle long enough (tab backgrounded, laptop asleep)
  // that the token is expired or about to be, force a refresh rather than
  // send a stale one — the background auto-refresh timer isn't reliable
  // across long idle periods.
  if (data.session && data.session.expires_at * 1000 < Date.now() + 60000) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.data.session) data = refreshed.data;
  }
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

const STATUS_CONFIG = {
  'interested': { label: 'Interested', color: '#4ade80', bg: 'rgba(74,222,128,0.15)' },
  'studying':   { label: 'Studying',   color: '#60a5fa', bg: 'rgba(96,165,250,0.15)' },
  'not interested': { label: 'Not Interested', color: '#f87171', bg: 'rgba(248,113,113,0.15)' },
  'moved':      { label: 'Moved',      color: '#facc15', bg: 'rgba(250,204,21,0.15)' },
  'do not call':{ label: 'Do Not Call',color: '#a1a1aa', bg: 'rgba(161,161,170,0.15)' },
};

function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG['interested'];
  return (
    <span style={{ color: cfg.color, background: cfg.bg, padding: '2px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600, letterSpacing: 0.5 }}>
      {cfg.label}
    </span>
  );
}

function Modal({ title, onClose, children, wide, big }) {
  // iOS Safari lets the page behind a fixed-position overlay still scroll on
  // touch (rubber-banding/scroll chaining) even with the body's overflow set
  // to hidden — and once the on-screen keyboard opens and resizes the visual
  // viewport, the background and the modal can end up reading touches at
  // mismatched coordinates, so a tap meant for one lands on the other
  // instead. Locking the body to its current scroll position for as long as
  // any modal is open removes the background as something that can move or
  // intercept touches at all. Saving/restoring whatever was there before (a
  // per-instance closure, not a global flag) keeps this correct even if a
  // modal is ever opened while another is still open.
  useEffect(() => {
    const scrollY = window.scrollY;
    const body = document.body;
    const prev = { position: body.style.position, top: body.style.top, width: body.style.width, overflow: body.style.overflow };
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    return () => {
      body.style.position = prev.position;
      body.style.top = prev.top;
      body.style.width = prev.width;
      body.style.overflow = prev.overflow;
      window.scrollTo(0, scrollY);
    };
  }, []);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal ${wide ? 'modal-wide' : ''} ${big ? 'modal-big' : ''}`} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ContactForm({ contact, onSave, onClose }) {
  const [form, setForm] = useState({
    name: contact?.name || '',
    address: contact?.address || '',
    phone: contact?.phone || '',
    territory: contact?.territory || '',
    status: contact?.status || 'interested',
    notes: contact?.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async e => {
    e.preventDefault();
    if (!form.name.trim()) { setError('Name is required'); return; }
    setSaving(true);
    setError('');
    try {
      let data, err;
      if (contact?.id) {
        ({ data, error: err } = await supabase.from('contacts').update({ ...form, updated_at: new Date() }).eq('id', contact.id).select().single());
      } else {
        ({ data, error: err } = await supabase.from('contacts').insert(form).select().single());
      }
      if (err) throw err;
      onSave(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="form">
      {error && <div className="error-msg"><AlertCircle size={14} /> {error}</div>}
      <div className="form-row">
        <label>Full Name *</label>
        <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. John Smith" />
      </div>
      <div className="form-row">
        <label>Address</label>
        <input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} placeholder="123 Main St" />
      </div>
      <div className="form-row">
        <label>Phone</label>
        <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="(555) 000-0000" />
      </div>
      <div className="form-row">
        <label>Territory / Area</label>
        <input value={form.territory} onChange={e => setForm(f => ({ ...f, territory: e.target.value }))} placeholder="e.g. North Side, Downtown" />
      </div>
      <div className="form-row">
        <label>Status</label>
        <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
          {Object.entries(STATUS_CONFIG).map(([val, cfg]) => (
            <option key={val} value={val}>{cfg.label}</option>
          ))}
        </select>
      </div>
      <div className="form-row">
        <label>Notes</label>
        <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={3} placeholder="Any general notes about this person..." />
      </div>
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : contact ? 'Save Changes' : 'Add Return Visit'}</button>
      </div>
    </form>
  );
}

function VisitForm({ contactId, visit, onSave, onClose }) {
  const [form, setForm] = useState({
    visit_date: visit?.visit_date || new Date().toISOString().split('T')[0],
    scripture: visit?.scripture || '',
    topic: visit?.topic || '',
    notes: visit?.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async e => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      let data, err;
      if (visit?.id) {
        ({ data, error: err } = await supabase.from('visits').update(form).eq('id', visit.id).select().single());
      } else {
        ({ data, error: err } = await supabase.from('visits').insert({ ...form, contact_id: contactId }).select().single());
      }
      if (err) throw err;
      onSave(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="form">
      {error && <div className="error-msg"><AlertCircle size={14} /> {error}</div>}
      <div className="form-row">
        <label>Date of Visit</label>
        <input type="date" value={form.visit_date} onChange={e => setForm(f => ({ ...f, visit_date: e.target.value }))} />
      </div>
      <div className="form-row">
        <label>Scripture Shared</label>
        <input value={form.scripture} onChange={e => setForm(f => ({ ...f, scripture: e.target.value }))} placeholder="e.g. John 3:16, Psalm 83:18" />
      </div>
      <div className="form-row">
        <label>Topic / Subject Discussed</label>
        <input value={form.topic} onChange={e => setForm(f => ({ ...f, topic: e.target.value }))} placeholder="e.g. God's Kingdom, Paradise Earth" />
      </div>
      <div className="form-row">
        <label>Notes</label>
        <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={4} placeholder="What did you talk about? How did they respond? What to follow up on?" />
      </div>
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : visit ? 'Save Changes' : 'Log Visit'}</button>
      </div>
    </form>
  );
}

function VisitCard({ visit, onEdit, onDelete }) {
  const date = new Date(visit.visit_date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
  return (
    <div className="visit-card">
      <div className="visit-header">
        <span className="visit-date"><Calendar size={13} /> {date}</span>
        <div className="visit-actions">
          <button className="icon-btn small" onClick={() => onEdit(visit)}><Edit2 size={13} /></button>
          <button className="icon-btn small danger" onClick={() => onDelete(visit.id)}><Trash2 size={13} /></button>
        </div>
      </div>
      {visit.scripture && <div className="visit-field"><BookOpen size={13} /> <span><strong>Scripture:</strong> {visit.scripture}</span></div>}
      {visit.topic && <div className="visit-field"><Tag size={13} /> <span><strong>Topic:</strong> {visit.topic}</span></div>}
      {visit.notes && <div className="visit-notes">{visit.notes}</div>}
    </div>
  );
}

function ContactDetail({ contact, onBack, onUpdate, darkMode }) {
  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showVisitForm, setShowVisitForm] = useState(false);
  const [showEditContact, setShowEditContact] = useState(false);
  const [editingVisit, setEditingVisit] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const loadVisits = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('visits').select('*').eq('contact_id', contact.id).order('visit_date', { ascending: false });
    setVisits(data || []);
    setLoading(false);
  }, [contact.id]);

  useEffect(() => { loadVisits(); }, [loadVisits]);

  const handleVisitSave = (visit) => {
    setVisits(prev => {
      const idx = prev.findIndex(v => v.id === visit.id);
      if (idx >= 0) { const next = [...prev]; next[idx] = visit; return next; }
      return [visit, ...prev];
    });
    setShowVisitForm(false);
    setEditingVisit(null);
  };

  const handleDeleteVisit = async (id) => {
    await supabase.from('visits').delete().eq('id', id);
    setVisits(prev => prev.filter(v => v.id !== id));
    setConfirmDelete(null);
  };

  const handleDeleteContact = async () => {
    await supabase.from('contacts').delete().eq('id', contact.id);
    onBack(true);
  };

  return (
    <div className="detail-view">
      <div className="detail-header">
        <button className="back-btn" onClick={() => onBack(false)}><ChevronLeft size={18} /> Back</button>
        <div className="detail-header-actions">
          <button className="btn-secondary small" onClick={() => setShowEditContact(true)}><Edit2 size={14} /> Edit</button>
          <button className="btn-danger small" onClick={() => setConfirmDelete('contact')}><Trash2 size={14} /></button>
        </div>
      </div>

      <div className="contact-profile">
        <div className="contact-avatar">{contact.name.charAt(0).toUpperCase()}</div>
        <div className="contact-info">
          <h1>{contact.name}</h1>
          <StatusBadge status={contact.status} />
          {contact.address && <div className="contact-meta"><MapPin size={14} /> {contact.address}</div>}
          {contact.phone && <div className="contact-meta"><Phone size={14} /> {contact.phone}</div>}
          {contact.territory && <div className="contact-meta"><Filter size={14} /> {contact.territory}</div>}
        </div>
      </div>

      {contact.notes && <div className="contact-notes-box"><p>{contact.notes}</p></div>}

      <div className="visits-section">
        <div className="visits-header">
          <h2>Visit History <span className="count-badge">{visits.length}</span></h2>
          <button className="btn-primary small" onClick={() => setShowVisitForm(true)}><Plus size={14} /> Log Visit</button>
        </div>

        {loading ? <div className="loading">Loading visits...</div> :
          visits.length === 0 ? (
            <div className="empty-visits">
              <BookOpen size={32} />
              <p>No visits logged yet.</p>
              <button className="btn-primary" onClick={() => setShowVisitForm(true)}>Log First Visit</button>
            </div>
          ) : (
            <div className="visits-list">
              {visits.map(v => (
                <VisitCard key={v.id} visit={v}
                  onEdit={v => { setEditingVisit(v); setShowVisitForm(true); }}
                  onDelete={id => setConfirmDelete(id)} />
              ))}
            </div>
          )
        }
      </div>

      {showVisitForm && (
        <Modal title={editingVisit ? 'Edit Visit' : 'Log a Visit'} onClose={() => { setShowVisitForm(false); setEditingVisit(null); }}>
          <VisitForm contactId={contact.id} visit={editingVisit} onSave={handleVisitSave} onClose={() => { setShowVisitForm(false); setEditingVisit(null); }} />
        </Modal>
      )}

      {showEditContact && (
        <Modal title="Edit Return Visit" onClose={() => setShowEditContact(false)}>
          <ContactForm contact={contact} onSave={updated => { onUpdate(updated); setShowEditContact(false); }} onClose={() => setShowEditContact(false)} />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm Delete" onClose={() => setConfirmDelete(null)}>
          <div className="form">
            <p style={{ marginBottom: 16 }}>
              {confirmDelete === 'contact'
                ? `Are you sure you want to delete ${contact.name} and all their visits? This cannot be undone.`
                : 'Delete this visit? This cannot be undone.'}
            </p>
            <div className="form-actions">
              <button className="btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn-danger"
                onClick={() => confirmDelete === 'contact' ? handleDeleteContact() : handleDeleteVisit(confirmDelete)}>
                Delete
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ContactCard({ contact, onClick }) {
  return (
    <div className="contact-card" onClick={() => onClick(contact)}>
      <div className="card-avatar">{contact.name.charAt(0).toUpperCase()}</div>
      <div className="card-body">
        <div className="card-top">
          <h3>{contact.name}</h3>
          <StatusBadge status={contact.status} />
        </div>
        {contact.address && <div className="card-meta"><MapPin size={12} /> {contact.address}</div>}
        {contact.territory && <div className="card-meta"><Filter size={12} /> {contact.territory}</div>}
        {contact.visit_count > 0 && <div className="card-meta"><Calendar size={12} /> {contact.visit_count} visit{contact.visit_count !== 1 ? 's' : ''}</div>}
      </div>
      <ChevronDown size={16} style={{ transform: 'rotate(-90deg)', opacity: 0.4, flexShrink: 0 }} />
    </div>
  );
}

function StudyLogForm({ entry, onSave, onClose, onDelete, onCalendarWarning }) {
  const [form, setForm] = useState({
    log_date: entry?.log_date || new Date().toISOString().split('T')[0],
    start_time: entry?.start_time?.slice(0, 5) || '',
    end_time: entry?.end_time?.slice(0, 5) || '',
    scripture_ref: entry?.scripture_ref || '',
    topic: entry?.topic || '',
    notes: entry?.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Throws on failure — the caller decides whether that should block the
  // save or just surface a warning. Previously this only checked resp.ok
  // implicitly (via calData.eventId), so an error response like a 401 was
  // silently ignored: no thrown exception, no warning, nothing.
  const pushToCalendar = async (savedEntry) => {
    const resp = await fetch('/api/calendar-push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify({
        action: savedEntry.calendar_event_id ? 'update' : 'create',
        eventId: savedEntry.calendar_event_id,
        event: {
          summary: savedEntry.topic || savedEntry.scripture_ref || 'Study',
          description: [savedEntry.scripture_ref, savedEntry.notes].filter(Boolean).join('\n\n'),
          date: savedEntry.log_date,
          startTime: savedEntry.start_time || null,
          endTime: savedEntry.end_time || null,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      }),
    });
    const calData = await resp.json();
    if (!resp.ok) throw new Error(calData.error || `Calendar sync failed (${resp.status})`);
    if (calData.eventId && calData.eventId !== savedEntry.calendar_event_id) {
      await supabase.from('study_log').update({ calendar_event_id: calData.eventId }).eq('id', savedEntry.id);
      savedEntry.calendar_event_id = calData.eventId;
    }
  };

  const handleSubmit = async e => {
    e.preventDefault();
    if ((form.start_time && !form.end_time) || (!form.start_time && form.end_time)) {
      setError('Enter both a start and end time, or leave both blank');
      return;
    }
    if (form.start_time && form.end_time && form.end_time <= form.start_time) {
      setError('End time must be after start time');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = { ...form, start_time: form.start_time || null, end_time: form.end_time || null };
      let data, err;
      if (entry?.id) {
        ({ data, error: err } = await supabase.from('study_log').update(payload).eq('id', entry.id).select().single());
      } else {
        ({ data, error: err } = await supabase.from('study_log').insert(payload).select().single());
      }
      if (err) throw err;
      // A calendar sync failure shouldn't block the save (the entry is
      // already recorded either way) — but it needs to be visible, not
      // swallowed, so surface it to the parent instead of failing silently.
      try {
        await pushToCalendar(data);
      } catch (calErr) {
        console.warn('Calendar push failed:', calErr);
        onCalendarWarning?.(`Saved, but calendar sync failed: ${calErr.message}`);
      }
      onSave(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="form">
      {error && <div className="error-msg"><AlertCircle size={14} /> {error}</div>}
      <div className="form-row">
        <label>Date</label>
        <input type="date" value={form.log_date} onChange={e => setForm(f => ({ ...f, log_date: e.target.value }))} />
      </div>
      <div className="form-row-split">
        <div className="form-row">
          <label>Start Time (optional)</label>
          <input type="time" value={form.start_time} onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} />
        </div>
        <div className="form-row">
          <label>End Time (optional)</label>
          <input type="time" value={form.end_time} onChange={e => setForm(f => ({ ...f, end_time: e.target.value }))} />
        </div>
      </div>
      <div className="form-row">
        <label>Scripture</label>
        <input value={form.scripture_ref} onChange={e => setForm(f => ({ ...f, scripture_ref: e.target.value }))} placeholder="e.g. Acts 17:26, 27" />
      </div>
      <div className="form-row">
        <label>Topic</label>
        <input value={form.topic} onChange={e => setForm(f => ({ ...f, topic: e.target.value }))} placeholder="e.g. Weekly Bible reading" />
      </div>
      <div className="form-row">
        <label>Notes</label>
        <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={4} placeholder="What stood out? Any thoughts to follow up on?" />
      </div>
      <div className="form-actions">
        {entry && onDelete && (
          <button type="button" className="btn-danger" style={{ marginRight: 'auto' }} onClick={() => onDelete(entry)}>
            <Trash2 size={14} />
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : entry ? 'Save Changes' : 'Log Study'}</button>
      </div>
    </form>
  );
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function groupStudyEntriesByMonth(entries) {
  const groups = {};
  for (const e of entries) {
    const [year, month] = e.log_date.split('-');
    const key = `${year}-${month}`;
    if (!groups[key]) groups[key] = { key, year: Number(year), month: Number(month), entries: [] };
    groups[key].entries.push(e);
  }
  return Object.values(groups)
    .sort((a, b) => a.key.localeCompare(b.key))
    .map(g => ({ ...g, entries: [...g.entries].sort((a, b) => a.log_date.localeCompare(b.log_date)) }));
}

function formatTimeOfDay(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function StudyLogBoardCard({ entry, onClick }) {
  const day = Number(entry.log_date.split('-')[2]);
  const label = entry.scripture_ref || entry.topic || 'Untitled';
  const timeRange = entry.start_time && entry.end_time
    ? `${formatTimeOfDay(entry.start_time)}–${formatTimeOfDay(entry.end_time)}`
    : null;
  return (
    <button
      type="button"
      className={`study-card ${entry.scripture_ref ? 'has-scripture' : ''}`}
      onClick={onClick}
    >
      <span className="study-card-day">{day}{timeRange ? ` · ${timeRange}` : ''}</span>
      <span className="study-card-text">{label}</span>
    </button>
  );
}

function StudyLogView() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [calendarWarning, setCalendarWarning] = useState('');

  const loadEntries = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('study_log').select('*').order('log_date', { ascending: false });
    setEntries(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { loadEntries(); }, [loadEntries]);

  const handleSave = (entry) => {
    setEntries(prev => {
      const idx = prev.findIndex(e => e.id === entry.id);
      if (idx >= 0) { const next = [...prev]; next[idx] = entry; return next; }
      return [entry, ...prev].sort((a, b) => b.log_date.localeCompare(a.log_date));
    });
    setShowForm(false);
    setEditingEntry(null);
  };

  const handleDelete = async (entry) => {
    if (entry.calendar_event_id) {
      try {
        const resp = await fetch('/api/calendar-push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
          body: JSON.stringify({ action: 'delete', eventId: entry.calendar_event_id }),
        });
        if (!resp.ok) {
          const calData = await resp.json().catch(() => ({}));
          throw new Error(calData.error || `Calendar delete failed (${resp.status})`);
        }
      } catch (calErr) {
        console.warn('Calendar delete failed:', calErr);
        setCalendarWarning(`Deleted, but removing the calendar event failed: ${calErr.message}`);
      }
    }
    await supabase.from('study_log').delete().eq('id', entry.id);
    setEntries(prev => prev.filter(e => e.id !== entry.id));
    setConfirmDelete(null);
  };

  const monthGroups = groupStudyEntriesByMonth(entries);

  return (
    <div className="detail-view">
      <div className="visits-header">
        <h2>Study Log <span className="count-badge">{entries.length}</span></h2>
        <button className="btn-primary small" onClick={() => setShowForm(true)}><Plus size={14} /> Log Study</button>
      </div>

      {calendarWarning && (
        <div className="error-msg" style={{ marginBottom: 12 }}>
          <AlertCircle size={14} /> {calendarWarning}
          <button type="button" className="icon-btn small" style={{ marginLeft: 'auto' }} onClick={() => setCalendarWarning('')}>
            <X size={14} />
          </button>
        </div>
      )}

      {loading ? <div className="loading">Loading study log...</div> :
        entries.length === 0 ? (
          <div className="empty-visits">
            <BookOpen size={32} />
            <p>No study entries logged yet.</p>
            <button className="btn-primary" onClick={() => setShowForm(true)}>Log First Entry</button>
          </div>
        ) : (
          <div className="study-board">
            {monthGroups.map(g => (
              <div key={g.key} className="study-board-column">
                <div className="study-board-column-header">
                  <span>{MONTH_NAMES[g.month - 1]} {g.year}</span>
                  <span className="count-badge">{g.entries.length}</span>
                </div>
                <div className="study-board-cards">
                  {g.entries.map(e => (
                    <StudyLogBoardCard key={e.id} entry={e}
                      onClick={() => { setEditingEntry(e); setShowForm(true); }} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      }

      {showForm && (
        <Modal title={editingEntry ? 'Edit Study Entry' : 'Log Study'} onClose={() => { setShowForm(false); setEditingEntry(null); }}>
          <StudyLogForm entry={editingEntry} onSave={handleSave}
            onClose={() => { setShowForm(false); setEditingEntry(null); }}
            onDelete={entry => { setShowForm(false); setEditingEntry(null); setConfirmDelete(entry); }}
            onCalendarWarning={setCalendarWarning} />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm Delete" onClose={() => setConfirmDelete(null)}>
          <div className="form">
            <p style={{ marginBottom: 16 }}>Delete this study entry? This cannot be undone.</p>
            <div className="form-actions">
              <button className="btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn-danger" onClick={() => handleDelete(confirmDelete)}>Delete</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

const BOOK_NUMBERS = {
  Genesis: 1, Exodus: 2, Leviticus: 3, Numbers: 4, Deuteronomy: 5,
  Joshua: 6, Judges: 7, Ruth: 8, '1 Samuel': 9, '2 Samuel': 10,
  '1 Kings': 11, '2 Kings': 12, '1 Chronicles': 13, '2 Chronicles': 14,
  Ezra: 15, Nehemiah: 16, Esther: 17, Job: 18, Psalms: 19,
  Proverbs: 20, Ecclesiastes: 21, 'Song of Solomon': 22, Isaiah: 23,
  Jeremiah: 24, Lamentations: 25, Ezekiel: 26, Daniel: 27,
  Hosea: 28, Joel: 29, Amos: 30, Obadiah: 31, Jonah: 32,
  Micah: 33, Nahum: 34, Habakkuk: 35, Zephaniah: 36, Haggai: 37,
  Zechariah: 38, Malachi: 39, Matthew: 40, Mark: 41, Luke: 42,
  John: 43, Acts: 44, Romans: 45, '1 Corinthians': 46,
  '2 Corinthians': 47, Galatians: 48, Ephesians: 49, Philippians: 50,
  Colossians: 51, '1 Thessalonians': 52, '2 Thessalonians': 53,
  '1 Timothy': 54, '2 Timothy': 55, Titus: 56, Philemon: 57,
  Hebrews: 58, James: 59, '1 Peter': 60, '2 Peter': 61, '1 John': 62,
  '2 John': 63, '3 John': 64, Jude: 65, Revelation: 66,
};

function buildWolUrl(book, chapter, verse) {
  const bookNum = BOOK_NUMBERS[book];
  if (!bookNum || !chapter) return null;
  const url = `https://wol.jw.org/en/wol/b/r1/lp-e/nwtsty/${bookNum}/${chapter}`;
  return verse ? `${url}#v${bookNum}-${chapter}-${verse}-1` : url;
}

function StudyNoteCard({ note }) {
  const wolUrl = buildWolUrl(note.scripture_book, note.scripture_chapter, note.scripture_verse_start);
  return (
    <div className="visit-card">
      <div className="visit-header">
        <span className="visit-date">
          <BookOpen size={13} />
          {wolUrl ? (
            <a href={wolUrl} target="_blank" rel="noopener noreferrer" className="scripture-link">
              {note.scripture_ref}
            </a>
          ) : (
            note.scripture_ref || note.publication_ref || 'Note'
          )}
        </span>
      </div>
      {note.title && <div className="visit-field"><strong>{note.title}</strong></div>}
      <div className="visit-notes">{note.content}</div>
      {note.tags?.length > 0 && (
        <div className="note-tags">
          {note.tags.map(t => <span key={t} className="note-tag">{t}</span>)}
        </div>
      )}
    </div>
  );
}

// Notes loaded for plain browsing (no search/tag filter active) when there
// are more than this many in the table — past this, we show only the most
// recent page rather than trying to fetch (and render) the entire thing.
const STUDY_NOTES_BROWSE_LIMIT = 300;
const STUDY_NOTES_SEARCH_LIMIT = 300;

function StudyNotesView({ highlightNote, onHighlighted }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('all');
  const [tags, setTags] = useState([]);
  const [totalCount, setTotalCount] = useState(null);
  const noteRefs = useRef({});

  // The full tag list, across the whole table — not derived from `notes`,
  // since at 13,000+ rows `notes` is only ever a page of the table, never
  // everything, so tags on older notes would otherwise just be missing from
  // the dropdown entirely.
  useEffect(() => {
    supabase.rpc('study_notes_distinct_tags').then(({ data }) => {
      if (data) setTags(data.map(r => r.tag).filter(Boolean));
    });
  }, []);

  // Runs the actual DB query for the current search/tag — this table is
  // large enough (13,000+ rows) that Supabase/PostgREST's default per-request
  // row cap silently truncates an unlimited `select('*')` to its newest
  // rows, so search has to be a real server-side filter, not a client-side
  // scan of whatever page happened to load.
  const runQuery = useCallback(async (term, tag) => {
    setLoading(true);
    let query = supabase.from('study_notes').select('*', { count: 'exact' });
    const t = term.trim();
    if (t) {
      const like = `%${t}%`;
      query = query.or(`title.ilike.${like},content.ilike.${like},scripture_ref.ilike.${like},publication_ref.ilike.${like}`);
    }
    if (tag !== 'all') query = query.contains('tags', [tag]);
    const filtered = Boolean(t) || tag !== 'all';
    query = query.order('note_created_at', { ascending: false })
      .limit(filtered ? STUDY_NOTES_SEARCH_LIMIT : STUDY_NOTES_BROWSE_LIMIT);
    const { data, count } = await query;
    setNotes(data || []);
    setTotalCount(count ?? null);
    setLoading(false);
  }, []);

  // Debounced so typing doesn't fire a query per keystroke against 13,000+ rows.
  useEffect(() => {
    const t = setTimeout(() => runQuery(search, tagFilter), search ? 350 : 0);
    return () => clearTimeout(t);
  }, [search, tagFilter, runQuery]);

  // A note jumped to via a research-assistant reference chip can be far
  // outside whatever page is currently loaded — fetch it directly by id so
  // the jump always lands, regardless of search/tag state or how old it is.
  useEffect(() => {
    if (!highlightNote || notes.some(n => n.id === highlightNote.id)) return;
    supabase.from('study_notes').select('*').eq('id', highlightNote.id).single()
      .then(({ data }) => { if (data) setNotes(prev => [data, ...prev]); });
  }, [highlightNote, notes]);

  useEffect(() => {
    if (!highlightNote) return;
    const el = noteRefs.current[highlightNote.id];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const t = setTimeout(() => onHighlighted?.(), 2500);
    return () => clearTimeout(t);
  }, [notes, highlightNote, onHighlighted]);

  const showingPartial = !search && tagFilter === 'all' && totalCount > notes.length;

  return (
    <>
      <div className="filters-bar">
        <div className="search-wrap">
          <Search size={16} className="search-icon" />
          <input className="search-input" placeholder="Search notes, scriptures..." value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button className="icon-btn small" onClick={() => setSearch('')}><X size={14} /></button>}
        </div>
        {tags.length > 0 && (
          <select className="filter-select" value={tagFilter} onChange={e => setTagFilter(e.target.value)}>
            <option value="all">All Tags</option>
            {tags.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
      </div>
      {showingPartial && (
        <p className="list-hint">
          Showing the {notes.length} most recent of {totalCount.toLocaleString()} notes — search above to reach older ones.
        </p>
      )}
      <main className="contacts-list">
        {loading ? (
          <div className="loading">Loading notes...</div>
        ) : notes.length === 0 ? (
          <div className="empty-state">
            <BookOpen size={48} />
            <h3>{totalCount === 0 ? 'No notes imported yet' : 'No results found'}</h3>
            <p>{totalCount === 0 ? 'Import your JW Library notes to see them here.' : 'Try a different search or tag.'}</p>
          </div>
        ) : (
          <div className="visits-list">
            {notes.map(n => (
              <div
                key={n.id}
                ref={el => { noteRefs.current[n.id] = el; }}
                className={highlightNote?.id === n.id ? 'note-highlight' : ''}
              >
                <StudyNoteCard note={n} />
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  );
}

function SourceBadge({ source }) {
  return source === 'bear'
    ? <span className="source-badge bear">Note</span>
    : <span className="source-badge jw">JW Library</span>;
}

function SearchResultCard({ result, onEdit }) {
  const [expanded, setExpanded] = useState(false);
  const isBear = result.source === 'bear';
  const refs = isBear
    ? (result.scripture_refs || [])
    : (result.scripture_ref
        ? [{ ref: result.scripture_ref, book: result.scripture_book, chapter: result.scripture_chapter, verse_start: result.scripture_verse_start }]
        : []);
  const isLong = result.content?.length > 400;
  const snippet = expanded || !isLong ? result.content : result.content.slice(0, 400) + '…';

  return (
    <div className="visit-card">
      <div className="visit-header">
        <SourceBadge source={result.source} />
        {isBear && onEdit && (
          <button type="button" className="icon-btn small" title="Edit in Notes" onClick={onEdit}><Edit2 size={13} /></button>
        )}
      </div>
      {result.title && <div className="visit-field"><strong>{result.title}</strong></div>}
      {refs.length > 0 && (
        <div className="note-tags" style={{ marginBottom: 8 }}>
          {refs.map((r, i) => {
            const url = buildWolUrl(r.book, r.chapter, r.verse_start);
            return url ? (
              <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="scripture-link note-tag">{r.ref}</a>
            ) : (
              <span key={i} className="note-tag">{r.ref}</span>
            );
          })}
        </div>
      )}
      <div className="visit-notes" style={{ whiteSpace: 'pre-wrap' }}>{snippet}</div>
      {isLong && (
        <button type="button" className="show-more-btn" onClick={() => setExpanded(e => !e)}>
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
      {result.tags?.length > 0 && (
        <div className="note-tags">
          {result.tags.map(t => <span key={t} className="note-tag">{t}</span>)}
        </div>
      )}
    </div>
  );
}

function bearNoteIdFromTitle(title) {
  const hash = Array.from(title.toLowerCase()).reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0);
  return 'manual-' + Math.abs(hash).toString(36);
}

function parseHashtags(text) {
  return [...new Set((text.match(/#[\w-]+/g) || []).map(t => t.slice(1)))];
}

async function postBearNotes(notes) {
  const resp = await fetch('/api/bear-import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
    body: JSON.stringify({ notes }),
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || 'Import failed');
  return data;
}

function BearBulkUploadButton({ onDone }) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    setResult(null);
    try {
      const notes = await Promise.all(files.map(async (file) => {
        const text = (await file.text()).trim();
        const title = file.name.replace(/\.(md|markdown|txt)$/i, '');
        return {
          id: bearNoteIdFromTitle(title),
          title,
          content: text,
          tags: parseHashtags(text),
          created: new Date(file.lastModified || Date.now()).toISOString(),
          modified: new Date(file.lastModified || Date.now()).toISOString(),
        };
      }));
      const data = await postBearNotes(notes);
      setResult(`Imported ${data.imported} note${data.imported !== 1 ? 's' : ''} (${data.scriptureRefsFound} scripture reference${data.scriptureRefsFound !== 1 ? 's' : ''} found)`);
      onDone?.();
    } catch (err) {
      setResult('Error: ' + err.message);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
      <input ref={inputRef} type="file" accept=".md,.markdown,.txt" multiple style={{ display: 'none' }} onChange={handleFiles} />
      <button className="btn-secondary small" onClick={() => inputRef.current?.click()} disabled={uploading}>
        <Upload size={14} /> {uploading ? 'Uploading...' : 'Upload Files'}
      </button>
      {result && <p style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 220, textAlign: 'right' }}>{result}</p>}
    </div>
  );
}

const ATTACHMENT_ACCEPT = 'image/*,application/pdf';

function NoteAttachments({ noteId }) {
  const [attachments, setAttachments] = useState([]);
  const [urls, setUrls] = useState({});
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('note_attachments').select('*').eq('note_id', noteId).order('created_at');
    setAttachments(data || []);
  }, [noteId]);

  useEffect(() => { load(); }, [load]);

  // Signed URLs expire, so resolve them fresh whenever the attachment list
  // changes rather than storing them — the bucket is private.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(attachments.map(async (a) => {
        const { data } = await supabase.storage.from('note-attachments').createSignedUrl(a.storage_path, 3600);
        return [a.id, data?.signedUrl];
      }));
      if (!cancelled) setUrls(Object.fromEntries(entries));
    })();
    return () => { cancelled = true; };
  }, [attachments]);

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []).filter(f => f.type.startsWith('image/') || f.type === 'application/pdf');
    if (files.length === 0) return;
    setUploading(true);
    setError('');
    try {
      for (const file of files) {
        const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : '';
        const storagePath = `${noteId}/${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('note-attachments')
          .upload(storagePath, file, { contentType: file.type });
        if (uploadError) throw uploadError;

        const { error: insertError } = await supabase.from('note_attachments').insert({
          note_id: noteId, file_name: file.name, file_type: file.type, file_size: file.size, storage_path: storagePath,
        });
        if (insertError) throw insertError;
      }
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleDelete = async (attachment) => {
    await supabase.storage.from('note-attachments').remove([attachment.storage_path]);
    await supabase.from('note_attachments').delete().eq('id', attachment.id);
    setAttachments(prev => prev.filter(a => a.id !== attachment.id));
  };

  return (
    <div className="form-row">
      <label>Attachments</label>
      {error && <div className="error-msg"><AlertCircle size={14} /> {error}</div>}
      {attachments.length > 0 && (
        <div className="note-attachments-grid">
          {attachments.map(a => (
            <div key={a.id} className="note-attachment">
              {a.file_type.startsWith('image/') ? (
                urls[a.id] ? (
                  <a href={urls[a.id]} target="_blank" rel="noreferrer">
                    <img src={urls[a.id]} alt={a.file_name} className="note-attachment-thumb" />
                  </a>
                ) : (
                  <div className="note-attachment-file"><ImageIcon size={22} /></div>
                )
              ) : (
                <a href={urls[a.id] || '#'} target="_blank" rel="noreferrer" className="note-attachment-file">
                  <FileText size={22} />
                  <span>{a.file_name}</span>
                </a>
              )}
              <button type="button" className="icon-btn small danger note-attachment-remove" title="Remove" onClick={() => handleDelete(a)}>
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      <input ref={inputRef} type="file" accept={ATTACHMENT_ACCEPT} multiple style={{ display: 'none' }} onChange={handleFiles} />
      <button type="button" className="btn-secondary small" onClick={() => inputRef.current?.click()} disabled={uploading}>
        <Paperclip size={14} /> {uploading ? 'Uploading...' : 'Add Image / PDF'}
      </button>
    </div>
  );
}

function NoteEditor({ note, onSave, onClose, onDelete, presenting, setPresenting }) {
  const [title, setTitle] = useState(note?.title || '');
  const [content, setContent] = useState(note?.content || '');
  const [tags, setTags] = useState(note?.tags?.join(', ') || '');
  const [fontSize, setFontSize] = useState(note?.font_size || 'medium');
  const [lineSpacing, setLineSpacing] = useState(note?.line_spacing || 'normal');
  const [mode, setMode] = useState('format');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async e => {
    e.preventDefault();
    if (!content.trim()) { setError('Write something first'); return; }
    setSaving(true);
    setError('');
    try {
      const firstLine = content.trim().split('\n')[0].replace(/^#+\s*/, '').trim();
      const finalTitle = title.trim() || firstLine || 'Untitled';
      const parsedTags = tags.trim()
        ? tags.split(',').map(t => t.trim()).filter(Boolean)
        : parseHashtags(content);

      await postBearNotes([{
        id: note?.bear_note_id || bearNoteIdFromTitle(finalTitle),
        title: finalTitle,
        content: content.trim(),
        tags: parsedTags,
        created: note?.note_created_at || new Date().toISOString(),
        modified: new Date().toISOString(),
        font_size: fontSize,
        line_spacing: lineSpacing,
      }]);
      onSave();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (presenting) {
    return (
      <div className="note-present">
        <RichNoteEditor
          markdown={content}
          onChange={setContent}
          fontSize={fontSize}
          lineSpacing={lineSpacing}
          readOnly
        />
        <button type="button" className="note-present-edit-fab" onClick={() => setPresenting(false)}>
          <Edit2 size={14} /> Edit
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="form">
      {error && <div className="error-msg"><AlertCircle size={14} /> {error}</div>}
      <div className="form-row">
        <label>Title (optional — uses the first line if left blank)</label>
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Circuit Overseer visit talk" />
      </div>
      <div className="form-row">
        <div className="editor-tabs">
          <button type="button" className={`editor-tab-btn ${mode === 'format' ? 'active' : ''}`} onClick={() => setMode('format')}>Format</button>
          <button type="button" className={`editor-tab-btn ${mode === 'markdown' ? 'active' : ''}`} onClick={() => setMode('markdown')}>Markdown</button>
          {note && (
            <button type="button" className="editor-tab-btn present-tab-btn" onClick={() => setPresenting(true)} title="Hide editing controls for giving this talk">
              <Presentation size={13} /> Present
            </button>
          )}
        </div>
        {mode === 'format' ? (
          <RichNoteEditor
            markdown={content}
            onChange={setContent}
            fontSize={fontSize}
            lineSpacing={lineSpacing}
            onFontSizeChange={setFontSize}
            onLineSpacingChange={setLineSpacing}
          />
        ) : (
          <textarea value={content} onChange={e => setContent(e.target.value)} rows={16} className="note-markdown-source"
            placeholder={'Write in Markdown: **bold**, *italic*, `code`, - lists, [links](url).\n\nWrap scripture in ==Rev 21:3,4== to highlight it — those get auto-linked to wol.jw.org once saved.'} />
        )}
      </div>
      <div className="form-row">
        <label>Tags (optional, comma-separated — auto-detected from #hashtags if left blank)</label>
        <input value={tags} onChange={e => setTags(e.target.value)} placeholder="e.g. talk, convention" />
      </div>
      {note ? (
        <NoteAttachments noteId={note.id} />
      ) : (
        <div className="form-row">
          <label>Attachments</label>
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Save the note first to attach images or PDFs.</p>
        </div>
      )}
      <div className="form-actions">
        {note && onDelete && (
          <button type="button" className="btn-danger" style={{ marginRight: 'auto' }} onClick={() => onDelete(note)}>
            <Trash2 size={14} />
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : note ? 'Save Changes' : 'Save Note'}</button>
      </div>
    </form>
  );
}

function NoteCard({ note, onClick }) {
  const preview = note.content?.replace(/[#*`_~>]/g, '').replace(/==/g, '').replace(/\s+/g, ' ').trim();
  const attachmentCount = note.note_attachments?.[0]?.count || 0;
  return (
    <div className="visit-card note-card" onClick={onClick}>
      <div className="visit-header">
        <span className="visit-date"><BookOpen size={13} /> {note.title || 'Untitled'}</span>
        {attachmentCount > 0 && (
          <span style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 3 }}>
            <Paperclip size={12} /> {attachmentCount}
          </span>
        )}
      </div>
      {preview && <div className="visit-notes">{preview.length > 160 ? preview.slice(0, 160) + '…' : preview}</div>}
      {note.tags?.length > 0 && (
        <div className="note-tags">
          {note.tags.map(t => <span key={t} className="note-tag">{t}</span>)}
        </div>
      )}
    </div>
  );
}

function NotesView({ highlightNote, onHighlighted }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('all');
  const [tags, setTags] = useState([]);
  const [showEditor, setShowEditor] = useState(false);
  const [editingNote, setEditingNote] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [presenting, setPresenting] = useState(false);
  const noteRefs = useRef({});

  const loadNotes = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('bear_notes').select('*, note_attachments(count)').order('note_modified_at', { ascending: false });
    if (data) {
      setNotes(data);
      setTags([...new Set(data.flatMap(n => n.tags || []))].sort());
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadNotes(); }, [loadNotes]);

  useEffect(() => {
    if (!highlightNote || loading) return;
    const el = noteRefs.current[highlightNote.id];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const t = setTimeout(() => onHighlighted?.(), 2500);
    return () => clearTimeout(t);
  }, [highlightNote, loading, onHighlighted]);

  const openEditor = (note) => { setEditingNote(note); setShowEditor(true); setPresenting(false); };
  const closeEditor = () => { setShowEditor(false); setEditingNote(null); setPresenting(false); };

  const handleDelete = async (note) => {
    // The note_attachments rows cascade-delete with the note, but that
    // doesn't remove the underlying storage files — clear those first.
    const { data: attachments } = await supabase.from('note_attachments').select('storage_path').eq('note_id', note.id);
    if (attachments?.length) {
      await supabase.storage.from('note-attachments').remove(attachments.map(a => a.storage_path));
    }
    await supabase.from('bear_notes').delete().eq('id', note.id);
    setNotes(prev => prev.filter(n => n.id !== note.id));
    setTags([...new Set(notes.filter(n => n.id !== note.id).flatMap(n => n.tags || []))].sort());
    setConfirmDelete(null);
  };

  const filtered = notes.filter(n => {
    const q = search.toLowerCase();
    const matchSearch = !search || n.title?.toLowerCase().includes(q) || n.content?.toLowerCase().includes(q);
    const matchTag = tagFilter === 'all' || (n.tags || []).includes(tagFilter);
    return matchSearch && matchTag;
  });

  return (
    <>
      <div className="filters-bar">
        <div className="search-wrap">
          <Search size={16} className="search-icon" />
          <input className="search-input" placeholder="Search your notes..." value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button className="icon-btn small" onClick={() => setSearch('')}><X size={14} /></button>}
        </div>
        {tags.length > 0 && (
          <select className="filter-select" value={tagFilter} onChange={e => setTagFilter(e.target.value)}>
            <option value="all">All Tags</option>
            {tags.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <BearBulkUploadButton onDone={loadNotes} />
        <button className="btn-primary small" onClick={() => openEditor(null)}><Plus size={14} /> New Note</button>
      </div>
      <main className="contacts-list">
        {loading ? (
          <div className="loading">Loading notes...</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <BookOpen size={48} />
            <h3>{notes.length === 0 ? 'No notes yet' : 'No results found'}</h3>
            <p>{notes.length === 0 ? 'Write your first note, or upload files exported from Bear.' : 'Try a different search or tag.'}</p>
            {notes.length === 0 && <button className="btn-primary" onClick={() => openEditor(null)}><Plus size={16} /> Write First Note</button>}
          </div>
        ) : (
          <div className="visits-list">
            {filtered.map(n => (
              <div key={n.id} ref={el => { noteRefs.current[n.id] = el; }} className={highlightNote?.id === n.id ? 'note-highlight' : ''}>
                <NoteCard note={n} onClick={() => openEditor(n)} />
              </div>
            ))}
          </div>
        )}
      </main>

      {showEditor && (
        <Modal
          title={presenting ? (editingNote?.title || 'Untitled') : (editingNote ? 'Edit Note' : 'New Note')}
          onClose={closeEditor}
          wide
          big
        >
          <NoteEditor
            note={editingNote}
            onSave={() => { closeEditor(); loadNotes(); }}
            onClose={closeEditor}
            onDelete={(note) => { setShowEditor(false); setConfirmDelete(note); }}
            presenting={presenting}
            setPresenting={setPresenting}
          />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm Delete" onClose={() => setConfirmDelete(null)}>
          <div className="form">
            <p style={{ marginBottom: 16 }}>Delete "{confirmDelete.title}"? This cannot be undone.</p>
            <div className="form-actions">
              <button className="btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn-danger" onClick={() => handleDelete(confirmDelete)}>Delete</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function LetterCard({ letter, onClick }) {
  return (
    <div className="visit-card note-card" onClick={onClick}>
      <div className="visit-header">
        <span className="visit-date">{letter.url ? <Link2 size={13} /> : <FileText size={13} />} {letter.title}</span>
        {letter.letter_date && (
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {new Date(`${letter.letter_date}T00:00:00`).toLocaleDateString()}
          </span>
        )}
      </div>
      {letter.description && (
        <div className="visit-notes">
          {letter.description.length > 160 ? letter.description.slice(0, 160) + '…' : letter.description}
        </div>
      )}
      {letter.tags?.length > 0 && (
        <div className="note-tags">
          {letter.tags.map(t => <span key={t} className="note-tag">{t}</span>)}
        </div>
      )}
    </div>
  );
}

function LetterUploadButton({ onDone }) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []).filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (files.length === 0) return;
    setUploading(true);
    setResult(null);

    let uploaded = 0;
    const errors = [];
    for (const file of files) {
      try {
        const storagePath = `${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`;
        const { error: uploadError } = await supabase.storage
          .from('letters')
          .upload(storagePath, file, { contentType: 'application/pdf' });
        if (uploadError) throw uploadError;

        const { data: row, error: insertError } = await supabase
          .from('letters')
          .insert({ title: file.name.replace(/\.pdf$/i, ''), file_name: file.name, storage_path: storagePath, file_size: file.size })
          .select()
          .single();
        if (insertError) throw insertError;

        uploaded += 1;
        // Fire-and-forget: the letter is already saved and viewable either
        // way, this just fills in full-text search once it finishes.
        fetch('/api/letters-extract-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
          body: JSON.stringify({ letterId: row.id, storagePath }),
        }).catch(() => {});
      } catch (err) {
        errors.push(`${file.name}: ${err.message}`);
      }
    }

    setResult(errors.length > 0
      ? `Uploaded ${uploaded}, ${errors.length} failed (${errors[0]})`
      : `Uploaded ${uploaded} letter${uploaded !== 1 ? 's' : ''}`);
    onDone?.();
    setUploading(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
      <input ref={inputRef} type="file" accept="application/pdf" multiple style={{ display: 'none' }} onChange={handleFiles} />
      <button className="btn-primary small" onClick={() => inputRef.current?.click()} disabled={uploading}>
        <Upload size={14} /> {uploading ? 'Uploading...' : 'Upload Letter(s)'}
      </button>
      {result && <p style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 220, textAlign: 'right' }}>{result}</p>}
    </div>
  );
}

function AddLetterLinkForm({ onSave, onClose }) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    let normalizedUrl = url.trim();
    if (!normalizedUrl) { setError('Enter a URL'); return; }
    if (!/^https?:\/\//i.test(normalizedUrl)) normalizedUrl = `https://${normalizedUrl}`;
    setSaving(true);
    setError('');
    try {
      let host = normalizedUrl;
      try { host = new URL(normalizedUrl).hostname; } catch { /* keep raw url as fallback title */ }
      const { error: err } = await supabase.from('letters').insert({
        title: title.trim() || host,
        url: normalizedUrl,
      });
      if (err) throw err;
      onSave();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="form">
      {error && <div className="error-msg"><AlertCircle size={14} /> {error}</div>}
      <div className="form-row">
        <label>URL</label>
        <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://..." autoFocus />
      </div>
      <div className="form-row">
        <label>Title (optional — uses the page's domain if left blank)</label>
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Convention letter" />
      </div>
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Adding...' : 'Add Link'}</button>
      </div>
    </form>
  );
}

function LetterViewer({ letter, onSave, onClose, onDelete }) {
  const isLink = !letter.storage_path;
  const [title, setTitle] = useState(letter.title);
  const [url, setUrl] = useState(letter.url || '');
  const [description, setDescription] = useState(letter.description || '');
  const [tags, setTags] = useState(letter.tags?.join(', ') || '');
  const [letterDate, setLetterDate] = useState(letter.letter_date || '');
  const [signedUrl, setSignedUrl] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isLink) return;
    let cancelled = false;
    supabase.storage.from('letters').createSignedUrl(letter.storage_path, 3600).then(({ data, error: err }) => {
      if (cancelled) return;
      if (data) setSignedUrl(data.signedUrl);
      if (err) setPreviewError(err.message);
    });
    return () => { cancelled = true; };
  }, [isLink, letter.storage_path]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (isLink && !url.trim()) { setError('Enter a URL'); return; }
    setSaving(true);
    setError('');
    try {
      let normalizedUrl = url.trim();
      if (isLink && !/^https?:\/\//i.test(normalizedUrl)) normalizedUrl = `https://${normalizedUrl}`;
      const { error: err } = await supabase.from('letters').update({
        title: title.trim() || letter.file_name || normalizedUrl,
        description: description.trim() || null,
        tags: tags.trim() ? tags.split(',').map(t => t.trim()).filter(Boolean) : [],
        letter_date: letterDate || null,
        ...(isLink ? { url: normalizedUrl } : {}),
      }).eq('id', letter.id);
      if (err) throw err;
      onSave();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openUrl = isLink ? url : signedUrl;

  return (
    <div className="letter-viewer">
      <div className="letter-viewer-pdf">
        {isLink ? (
          <div className="empty-state">
            <Link2 size={32} />
            <p>{url || 'No URL set'}</p>
            {url && (
              <a className="btn-secondary" href={openUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={14} /> Open Link
              </a>
            )}
          </div>
        ) : previewError ? (
          <div className="empty-state"><AlertCircle size={32} /><p>{previewError}</p></div>
        ) : signedUrl ? (
          <iframe src={signedUrl} title={letter.title} className="letter-pdf-frame" />
        ) : (
          <div className="loading">Loading PDF…</div>
        )}
      </div>
      <form onSubmit={handleSave} className="form">
        {error && <div className="error-msg"><AlertCircle size={14} /> {error}</div>}
        {isLink && (
          <div className="form-row">
            <label>URL</label>
            <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://..." />
          </div>
        )}
        <div className="form-row">
          <label>Title</label>
          <input value={title} onChange={e => setTitle(e.target.value)} />
        </div>
        <div className="form-row-split">
          <div className="form-row">
            <label>Date on letter (optional)</label>
            <input type="date" value={letterDate} onChange={e => setLetterDate(e.target.value)} />
          </div>
          <div className="form-row">
            <label>Tags (comma-separated)</label>
            <input value={tags} onChange={e => setTags(e.target.value)} placeholder="e.g. meetings, finance" />
          </div>
        </div>
        <div className="form-row">
          <label>Description (optional)</label>
          <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3}
            placeholder="A short note on what this letter covers" />
        </div>
        <div className="form-actions">
          <button type="button" className="btn-danger" style={{ marginRight: 'auto' }} onClick={() => onDelete(letter)}>
            <Trash2 size={14} />
          </button>
          {!isLink && signedUrl && (
            <a className="btn-secondary" href={signedUrl} target="_blank" rel="noreferrer">Open in New Tab</a>
          )}
          <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
          <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </div>
      </form>
    </div>
  );
}

function LettersView() {
  const [letters, setLetters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('all');
  const [tags, setTags] = useState([]);
  const [viewingLetter, setViewingLetter] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [showAddLink, setShowAddLink] = useState(false);

  const loadLetters = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('letters').select('*').order('created_at', { ascending: false });
    if (data) {
      setLetters(data);
      setTags([...new Set(data.flatMap(l => l.tags || []))].sort());
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadLetters(); }, [loadLetters]);

  const handleDelete = async (letter) => {
    if (letter.storage_path) await supabase.storage.from('letters').remove([letter.storage_path]);
    await supabase.from('letters').delete().eq('id', letter.id);
    setLetters(prev => prev.filter(l => l.id !== letter.id));
    setConfirmDelete(null);
  };

  const filtered = letters.filter(l => {
    const q = search.toLowerCase();
    const matchSearch = !search ||
      l.title?.toLowerCase().includes(q) ||
      l.description?.toLowerCase().includes(q) ||
      l.content?.toLowerCase().includes(q);
    const matchTag = tagFilter === 'all' || (l.tags || []).includes(tagFilter);
    return matchSearch && matchTag;
  });

  return (
    <>
      <div className="filters-bar">
        <div className="search-wrap">
          <Search size={16} className="search-icon" />
          <input className="search-input" placeholder="Search letters..." value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button className="icon-btn small" onClick={() => setSearch('')}><X size={14} /></button>}
        </div>
        {tags.length > 0 && (
          <select className="filter-select" value={tagFilter} onChange={e => setTagFilter(e.target.value)}>
            <option value="all">All Tags</option>
            {tags.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <button className="btn-secondary small" onClick={() => setShowAddLink(true)}>
          <Link2 size={14} /> Add Link
        </button>
        <LetterUploadButton onDone={loadLetters} />
      </div>
      <main className="contacts-list">
        {loading ? (
          <div className="loading">Loading letters...</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <FileText size={48} />
            <h3>{letters.length === 0 ? 'No letters yet' : 'No results found'}</h3>
            <p>{letters.length === 0
              ? 'Upload a PDF, or add a link, to a letter or instructions from the jw.org hub to get started.'
              : 'Try a different search or tag.'}</p>
          </div>
        ) : (
          <div className="visits-list">
            {filtered.map(l => <LetterCard key={l.id} letter={l} onClick={() => setViewingLetter(l)} />)}
          </div>
        )}
      </main>

      {viewingLetter && (
        <Modal title={viewingLetter.title} onClose={() => setViewingLetter(null)} wide>
          <LetterViewer
            letter={viewingLetter}
            onSave={() => { setViewingLetter(null); loadLetters(); }}
            onClose={() => setViewingLetter(null)}
            onDelete={(letter) => { setViewingLetter(null); setConfirmDelete(letter); }}
          />
        </Modal>
      )}

      {showAddLink && (
        <Modal title="Add Link" onClose={() => setShowAddLink(false)}>
          <AddLetterLinkForm
            onSave={() => { setShowAddLink(false); loadLetters(); }}
            onClose={() => setShowAddLink(false)}
          />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm Delete" onClose={() => setConfirmDelete(null)}>
          <div className="form">
            <p style={{ marginBottom: 16 }}>Delete "{confirmDelete.title}"? This cannot be undone.</p>
            <div className="form-actions">
              <button className="btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn-danger" onClick={() => handleDelete(confirmDelete)}>Delete</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

// `extra` is only used for the separate "other sources" answer:
// { mode: 'other', wolAnswer }. The wol thread is sent as-is either way — it
// is built from each turn's wol answer only, so an other-sources answer never
// feeds back into the wol.jw.org answers.
async function callResearchAPI(question, thread, onDelta, extra = {}) {
  const res = await fetch('/api/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
    body: JSON.stringify({
      question,
      thread: thread.map((t) => ({ q: t.q, a: t.rawA })),
      ...extra,
    }),
  });

  // The server streams the answer as it's generated (type: "delta") to keep
  // real data flowing over a long search instead of relying on silence +
  // occasional heartbeats, plus blank-line heartbeats for stretches with no
  // text yet, then one final "done" line with the full payload.
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result = null;

  const handleLine = (line) => {
    if (!line.trim()) return;
    const parsed = JSON.parse(line);
    if (parsed.type === 'delta') onDelta?.(parsed.text);
    else result = parsed;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) handleLine(line);
  }
  if (buffer.trim()) handleLine(buffer);
  if (!result) throw new Error('No response received');
  if (result.error) throw new Error(result.error);
  return { answer: result.answer, references: result.references || [] };
}

// A dropped connection (mobile/WiFi blip, backgrounded tab) throws a
// TypeError from fetch itself ("Load failed" / "Failed to fetch"), distinct
// from an Error we throw for a server-reported failure. That's transient, so
// give it one automatic retry before surfacing it — for both a brand-new
// question and a follow-up, since either can hit the same kind of blip.
async function callResearchAPIWithRetry(question, thread, onDelta, onRetry, extra) {
  try {
    return await callResearchAPI(question, thread, onDelta, extra);
  } catch (err) {
    if (!(err instanceof TypeError)) throw err;
    await new Promise((r) => setTimeout(r, 1000));
    onRetry?.();
    return await callResearchAPI(question, thread, onDelta, extra);
  }
}

// What gets saved to research_sessions.turns for one turn. `other` (the
// separate outside-sources answer) is only present once it has been asked for.
function serializeTurn(t) {
  return {
    q: t.q,
    a: t.rawA,
    references: t.references,
    ...(t.other ? { other: t.other.rawA } : {}),
  };
}

function NoteReferenceChips({ references, onNavigateToNote }) {
  if (!references || references.length === 0) return null;
  return (
    <div className="note-ref-chips">
      {references.map((ref) => (
        <button
          key={`${ref.table}:${ref.id}`}
          type="button"
          className="note-ref-chip"
          onClick={() => onNavigateToNote(ref)}
          title={ref.table === 'bear_notes' ? 'Jump to this note in Search' : 'Jump to this note in Study Notes'}
        >
          <BookOpen size={12} /> {ref.title}
        </button>
      ))}
    </div>
  );
}

function FollowUpInput({ value, onChange, onSubmit, disabled }) {
  const taRef = useRef(null);
  const prevValueRef = useRef(value);

  // Auto-grows the box as you type. Resetting height to 'auto' before
  // remeasuring is only actually needed to detect a *shrink* (deleted
  // text) — scrollHeight already reflects overflow correctly while
  // growing, without that reset. Skipping it while typing forward (the
  // overwhelmingly common case) avoids forcing a shrink-then-grow reflow
  // on every keystroke, which was fighting with mobile Safari's "keep the
  // focused input visible" behavior and scrolling this box up behind the
  // sticky header as soon as you started typing.
  useEffect(() => {
    const ta = taRef.current;
    const grew = value.length >= prevValueRef.current.length;
    prevValueRef.current = value;
    if (!ta) return;
    if (grew) {
      if (ta.scrollHeight > ta.clientHeight) ta.style.height = `${ta.scrollHeight}px`;
    } else {
      ta.style.height = 'auto';
      ta.style.height = `${ta.scrollHeight}px`;
    }
  }, [value]);

  return (
    <textarea
      ref={taRef}
      className="followup-textarea"
      rows={1}
      placeholder="Ask a follow-up..."
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSubmit(); }
      }}
      disabled={disabled}
    />
  );
}

function AIAnswerCard({ question, resumeSession, onResumed, onNavigateToNote }) {
  const [thread, setThread] = useState([]);
  const [followUp, setFollowUp] = useState('');
  const [pendingQuestion, setPendingQuestion] = useState('');
  const [status, setStatus] = useState('idle'); // idle | loading | done | error
  const [error, setError] = useState('');
  const [partialAnswer, setPartialAnswer] = useState('');
  const [isResumed, setIsResumed] = useState(false);
  // The separate "other sources" answer is asked for per turn, on demand.
  // `index` is the turn currently being looked up (null when idle).
  const [otherState, setOtherState] = useState({ index: null, partial: '', error: '', errorIndex: null });
  const askedFor = useRef(null);
  const resumedFor = useRef(null);
  const sessionIdRef = useRef(null);

  useEffect(() => {
    if (!question || askedFor.current === question) return;
    askedFor.current = question;
    sessionIdRef.current = null;
    setIsResumed(false);
    setOtherState({ index: null, partial: '', error: '', errorIndex: null });
    setThread([]);
    setPendingQuestion(question);
    setStatus('loading');
    setError('');
    setPartialAnswer('');
    callResearchAPIWithRetry(
      question, [],
      (delta) => setPartialAnswer((p) => p + delta),
      () => setPartialAnswer(''),
    )
      .then(async ({ answer: rawA, references }) => {
        setThread([{ q: question, rawA, htmlA: formatAnswer(rawA), references }]);
        setStatus('done');
        // Saving history is a nice-to-have, not core to the answer the user is
        // waiting on — a failure here shouldn't surface as an error, just a
        // quiet console note (the answer itself already succeeded).
        try {
          const { data, error: saveErr } = await supabase
            .from('research_sessions')
            .insert({ first_question: question, turns: [{ q: question, a: rawA, references }] })
            .select('id')
            .single();
          if (saveErr) throw saveErr;
          sessionIdRef.current = data.id;
        } catch (saveErr) {
          console.warn('Failed to save research session:', saveErr);
        }
      })
      .catch((err) => {
        setError(err.message);
        setStatus('error');
      });
  }, [question]);

  // Loading a past session from the History list — separate trigger from
  // `question` above so it never fires a live API call, just hydrates state.
  useEffect(() => {
    if (!resumeSession || resumedFor.current === resumeSession.id) return;
    resumedFor.current = resumeSession.id;
    askedFor.current = resumeSession.first_question;
    sessionIdRef.current = resumeSession.id;
    setIsResumed(true);
    setOtherState({ index: null, partial: '', error: '', errorIndex: null });
    setThread((resumeSession.turns || []).map((t) => ({
      q: t.q, rawA: t.a, htmlA: formatAnswer(t.a), references: t.references || [],
      other: t.other ? { rawA: t.other, htmlA: formatAnswer(t.other) } : null,
    })));
    setStatus('done');
    setError('');
    onResumed?.();
  }, [resumeSession, onResumed]);

  const otherBusy = otherState.index !== null;

  // Like the follow-up save, a failure here is only a console note — the
  // answer itself already succeeded and is on screen.
  const saveTurns = async (turns) => {
    if (!sessionIdRef.current) return;
    const { error: saveErr } = await supabase
      .from('research_sessions')
      .update({ turns: turns.map(serializeTurn), updated_at: new Date() })
      .eq('id', sessionIdRef.current);
    if (saveErr) console.warn('Failed to update research session:', saveErr);
  };

  // Runs the separate outside-wol.jw.org answer for one turn, using that
  // turn's own wol answer for comparison. Follow-ups are held back while it
  // runs so the thread can't change underneath it.
  const askOtherSources = async (i) => {
    const turn = thread[i];
    if (!turn || otherBusy || status === 'loading') return;
    setOtherState({ index: i, partial: '', error: '', errorIndex: null });
    try {
      const result = await callResearchAPIWithRetry(
        turn.q, [],
        (delta) => setOtherState((s) => ({ ...s, partial: s.partial + delta })),
        () => setOtherState((s) => ({ ...s, partial: '' })),
        { mode: 'other', wolAnswer: turn.rawA },
      );
      const newThread = thread.map((t, j) => (
        j === i ? { ...t, other: { rawA: result.answer, htmlA: formatAnswer(result.answer) } } : t
      ));
      setThread(newThread);
      setOtherState({ index: null, partial: '', error: '', errorIndex: null });
      await saveTurns(newThread);
    } catch (err) {
      setOtherState({ index: null, partial: '', error: err.message, errorIndex: i });
    }
  };

  const askFollowUp = async () => {
    const q = followUp.trim();
    if (!q || status === 'loading' || otherBusy) return;
    setFollowUp('');
    setPendingQuestion(q);
    setStatus('loading');
    setError('');
    setPartialAnswer('');
    try {
      const result = await callResearchAPIWithRetry(
        q, thread,
        (delta) => setPartialAnswer((p) => p + delta),
        () => setPartialAnswer(''),
      );
      const { answer: rawA, references } = result;
      const newThread = [...thread, { q, rawA, htmlA: formatAnswer(rawA), references }];
      setThread(newThread);
      setStatus('done');
      await saveTurns(newThread);
    } catch (err) {
      // Restore the question so the user doesn't have to retype it to try again.
      setFollowUp(q);
      setError(err.message);
      setStatus('error');
    }
  };

  if (status === 'idle') return null;

  return (
    <div className="ai-answer-card">
      <div className="ai-answer-header"><Sparkles size={13} /> Research Assistant — wol.jw.org &amp; your notes</div>
      {thread.map((turn, i) => (
        <div key={i} style={i < thread.length - 1 ? { marginBottom: 14, paddingBottom: 14, borderBottom: '1px solid var(--border)' } : undefined}>
          {/* The very first question is already visible in the search bar above —
              redundant to repeat it here unless there's more history below it,
              or this thread was loaded from History (search bar shows nothing). */}
          {!(i === 0 && thread.length === 1 && !isResumed) && (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', fontStyle: 'italic', marginBottom: 6 }}>↪ {turn.q}</div>
          )}
          <div className="ai-answer-body" dangerouslySetInnerHTML={{ __html: turn.htmlA }} />
          <NoteReferenceChips references={turn.references} onNavigateToNote={onNavigateToNote} />

          {/* The separate outside-wol.jw.org answer: always its own card with
              its own label, so it can't be mistaken for the answer above. */}
          {turn.other && (
            <div className="ai-other-card">
              <div className="ai-other-header"><Globe size={12} /> Other sources — not wol.jw.org</div>
              <div className="ai-answer-body" dangerouslySetInnerHTML={{ __html: turn.other.htmlA }} />
            </div>
          )}
          {!turn.other && otherState.index === i && (
            <div className="ai-other-card">
              <div className="ai-other-header"><Globe size={12} /> Other sources — not wol.jw.org</div>
              {otherState.partial ? (
                <div className="ai-answer-body" dangerouslySetInnerHTML={{ __html: formatAnswer(otherState.partial) }} />
              ) : (
                <div className="loading" style={{ padding: '4px 0' }}>Checking other Bible reference sources...</div>
              )}
            </div>
          )}
          {!turn.other && otherState.index !== i && status !== 'loading' && (
            <button
              type="button"
              className="btn-secondary small ai-other-btn"
              onClick={() => askOtherSources(i)}
              disabled={otherBusy}
              title="Search lexicons, translators' notes, and other commentaries outside wol.jw.org"
            >
              <Globe size={13} /> Compare other sources
            </button>
          )}
          {otherState.error && otherState.errorIndex === i && (
            <div className="error-msg"><AlertCircle size={14} /> {otherState.error}</div>
          )}
        </div>
      ))}
      {status === 'loading' && (
        <>
          {thread.length > 0 && (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', fontStyle: 'italic', margin: '14px 0 6px', paddingTop: 14, borderTop: '1px solid var(--border)' }}>↪ {pendingQuestion}</div>
          )}
          {partialAnswer ? (
            <div className="ai-answer-body" dangerouslySetInnerHTML={{ __html: formatAnswer(partialAnswer) }} />
          ) : (
            <div className="loading" style={{ padding: '8px 0' }}>Researching wol.jw.org and your notes...</div>
          )}
        </>
      )}
      {status === 'error' && (
        <div className="error-msg"><AlertCircle size={14} /> {error}</div>
      )}
      {thread.length > 0 && status !== 'loading' && !otherBusy && (
        <div className="ai-followup-row">
          <div className="search-wrap" style={{ flex: 1 }}>
            <FollowUpInput value={followUp} onChange={setFollowUp} onSubmit={askFollowUp} />
          </div>
          <button className="btn-primary small" onClick={askFollowUp} disabled={!followUp.trim()}>Ask</button>
        </div>
      )}
    </div>
  );
}

function addMonths(year, month, n) {
  const total = year * 12 + (month - 1) + n;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

function monthKey(year, month) { return `${year}-${String(month).padStart(2, '0')}`; }

// Rolling ~12-month window starting this month, unioned with any month that
// already has a trade row — so a far-future confirmation (or an old one kept
// for reference) stays visible even outside the rolling window.
function buildTradeMonths(trades) {
  const today = new Date();
  const keys = new Set();
  for (let i = 0; i < 12; i++) {
    const { year, month } = addMonths(today.getFullYear(), today.getMonth() + 1, i);
    keys.add(monthKey(year, month));
  }
  trades.forEach(t => keys.add(t.trade_month.slice(0, 7)));

  return [...keys].sort().map(key => monthEntryFor(trades, key));
}

function TradeForm({ month, trade, onSave, onClose, onDelete }) {
  const [form, setForm] = useState({
    congregation: trade?.congregation || '',
    coordinator_name: trade?.coordinator_name || '',
    coordinator_phone: trade?.coordinator_phone || '',
    coordinator_email: trade?.coordinator_email || '',
    confirmed_date: trade?.confirmed_date || '',
    notes: trade?.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = { ...form, trade_month: `${month.key}-01`, confirmed_date: form.confirmed_date || null };
      const { data, error: err } = await supabase
        .from('pub_talk_trades')
        .upsert(payload, { onConflict: 'trade_month' })
        .select()
        .single();
      if (err) throw err;
      onSave(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="form">
      {error && <div className="error-msg"><AlertCircle size={14} /> {error}</div>}
      <div className="form-row">
        <label>Congregation</label>
        <input value={form.congregation} onChange={e => setForm(f => ({ ...f, congregation: e.target.value }))} placeholder="e.g. Bountiful" />
      </div>
      <div className="form-row">
        <label>Talk Coordinator</label>
        <input value={form.coordinator_name} onChange={e => setForm(f => ({ ...f, coordinator_name: e.target.value }))} placeholder="Name" />
      </div>
      <div className="form-row">
        <label>Phone</label>
        <input value={form.coordinator_phone} onChange={e => setForm(f => ({ ...f, coordinator_phone: e.target.value }))} placeholder="Optional" />
      </div>
      <div className="form-row">
        <label>Email</label>
        <input value={form.coordinator_email} onChange={e => setForm(f => ({ ...f, coordinator_email: e.target.value }))} placeholder="Optional" />
      </div>
      <div className="form-row">
        <label>Confirmed Date</label>
        <input type="date" value={form.confirmed_date} onChange={e => setForm(f => ({ ...f, confirmed_date: e.target.value }))} />
      </div>
      <div className="form-row">
        <label>Notes</label>
        <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={3} placeholder="Anything else worth recording" />
      </div>
      <div className="form-actions">
        {trade && onDelete && (
          <button type="button" className="btn-danger" style={{ marginRight: 'auto' }} onClick={() => onDelete(trade)}>
            <Trash2 size={14} />
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
      </div>
    </form>
  );
}

function TradeRow({ entry, onClick }) {
  const { year, month, trade } = entry;
  const label = `${MONTH_NAMES[month - 1]} ${year}`;
  let status, statusStyle;
  if (trade?.confirmed_date) {
    status = `Confirmed ${trade.confirmed_date}`;
    statusStyle = { color: '#4ade80' };
  } else if (trade?.congregation || trade?.coordinator_name) {
    status = 'Not yet confirmed';
    statusStyle = { color: '#facc15' };
  } else {
    status = 'Not arranged';
    statusStyle = { color: 'var(--text-muted)' };
  }

  return (
    <div className="visit-card" style={{ cursor: 'pointer' }} onClick={onClick}>
      <div className="visit-header">
        <span className="visit-date"><Calendar size={13} /> {label}</span>
        <span style={{ fontSize: 12, fontWeight: 600, ...statusStyle }}>{status}</span>
      </div>
      <div className="visit-field">
        <strong>{trade?.congregation || <span style={{ color: 'var(--text-muted)' }}>No congregation set</span>}</strong>
      </div>
      {trade?.coordinator_name && <div className="visit-field">{trade.coordinator_name}</div>}
      {trade?.notes && <div className="visit-notes">{trade.notes}</div>}
    </div>
  );
}

function monthEntryFor(trades, key) {
  const [year, month] = key.split('-').map(Number);
  return { key, year, month, trade: trades.find(t => t.trade_month.slice(0, 7) === key) || null };
}

function AddMonthPicker({ onPick, onClose }) {
  const today = new Date();
  const [value, setValue] = useState(monthKey(today.getFullYear(), today.getMonth() + 1));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (value) onPick(value);
  };

  return (
    <form onSubmit={handleSubmit} className="form">
      <div className="form-row">
        <label>Month</label>
        <input type="month" value={value} onChange={e => setValue(e.target.value)} required />
      </div>
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary">Continue</button>
      </div>
    </form>
  );
}

function TradesView() {
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingMonth, setEditingMonth] = useState(null);
  const [pickingMonth, setPickingMonth] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const loadTrades = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('pub_talk_trades').select('*').order('trade_month', { ascending: true });
    setTrades(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { loadTrades(); }, [loadTrades]);

  const handleSave = (row) => {
    setTrades(prev => {
      const idx = prev.findIndex(t => t.id === row.id);
      if (idx >= 0) { const next = [...prev]; next[idx] = row; return next; }
      return [...prev, row];
    });
    setEditingMonth(null);
  };

  const handleDelete = async (row) => {
    await supabase.from('pub_talk_trades').delete().eq('id', row.id);
    setTrades(prev => prev.filter(t => t.id !== row.id));
    setConfirmDelete(null);
    setEditingMonth(null);
  };

  const months = buildTradeMonths(trades);

  return (
    <div className="detail-view">
      <div className="visits-header">
        <h2>Public Talk Trades <span className="count-badge">{trades.length}</span></h2>
        <button className="btn-primary small" onClick={() => setPickingMonth(true)}><Plus size={14} /> Add Month</button>
      </div>
      <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
        Bilateral month trades confirmed with other congregations. Individual speaker scheduling still happens in NW Scheduler.
        The list below always shows the next 12 months — use Add Month for anything confirmed further out.
      </p>

      {loading ? <div className="loading">Loading trades...</div> : (
        <div className="visits-list">
          {months.map(entry => (
            <TradeRow key={entry.key} entry={entry} onClick={() => setEditingMonth(entry)} />
          ))}
        </div>
      )}

      {pickingMonth && (
        <Modal title="Add Month" onClose={() => setPickingMonth(false)}>
          <AddMonthPicker
            onPick={(key) => { setPickingMonth(false); setEditingMonth(monthEntryFor(trades, key)); }}
            onClose={() => setPickingMonth(false)}
          />
        </Modal>
      )}

      {editingMonth && (
        <Modal title={`${MONTH_NAMES[editingMonth.month - 1]} ${editingMonth.year}`} onClose={() => setEditingMonth(null)}>
          <TradeForm
            month={editingMonth}
            trade={editingMonth.trade}
            onSave={handleSave}
            onClose={() => setEditingMonth(null)}
            onDelete={(row) => setConfirmDelete(row)}
          />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm Delete" onClose={() => setConfirmDelete(null)}>
          <div className="form">
            <p style={{ marginBottom: 16 }}>Clear this month's trade info? This cannot be undone.</p>
            <div className="form-actions">
              <button className="btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn-danger" onClick={() => handleDelete(confirmDelete)}>Delete</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ResearchHistoryList({ onSelect }) {
  const [sessions, setSessions] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    supabase.from('research_sessions').select('*').order('updated_at', { ascending: false }).limit(50)
      .then(({ data }) => setSessions(data || []));
  }, []);

  const handleDelete = async (session) => {
    await supabase.from('research_sessions').delete().eq('id', session.id);
    setSessions((prev) => prev.filter((s) => s.id !== session.id));
    setConfirmDelete(null);
  };

  if (sessions === null) return <div className="loading">Loading history...</div>;

  if (sessions.length === 0) {
    return (
      <div className="empty-state">
        <History size={48} />
        <h3>No past sessions yet</h3>
        <p>Questions you ask the research assistant will show up here.</p>
      </div>
    );
  }

  return (
    <>
      <div className="visits-list">
        {sessions.map((s) => (
          <div key={s.id} className="visit-card note-card" onClick={() => onSelect(s)}>
            <div className="visit-header">
              <span className="visit-date">
                <Sparkles size={13} />
                {new Date(s.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
              <div className="visit-actions">
                <span className="count-badge">{s.turns.length}</span>
                <button
                  className="icon-btn small danger"
                  onClick={(e) => { e.stopPropagation(); setConfirmDelete(s); }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
            <div className="visit-notes">{s.first_question}</div>
          </div>
        ))}
      </div>

      {confirmDelete && (
        <Modal title="Confirm Delete" onClose={() => setConfirmDelete(null)}>
          <div className="form">
            <p style={{ marginBottom: 16 }}>Delete this research session? This cannot be undone.</p>
            <div className="form-actions">
              <button className="btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn-danger" onClick={() => handleDelete(confirmDelete)}>Delete</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function SearchView({ onNavigateToNote }) {
  const [query, setQuery] = useState('');
  const [askedQuestion, setAskedQuestion] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [resumeSession, setResumeSession] = useState(null);

  const performSearch = useCallback(async (q) => {
    if (!q) { setResults(null); setAskedQuestion(''); return; }
    setLoading(true);
    const [studyRes, bearRes] = await Promise.all([
      supabase.from('study_notes').select('*')
        .or(`title.ilike.%${q}%,content.ilike.%${q}%,scripture_ref.ilike.%${q}%,publication_ref.ilike.%${q}%`)
        .limit(50),
      supabase.from('bear_notes').select('*')
        .or(`title.ilike.%${q}%,content.ilike.%${q}%`)
        .limit(50),
    ]);
    const combined = [
      ...(studyRes.data || []).map(n => ({ ...n, source: 'jw' })),
      ...(bearRes.data || []).map(n => ({ ...n, source: 'bear' })),
    ].sort((a, b) => new Date(b.note_modified_at || b.note_created_at || 0) - new Date(a.note_modified_at || a.note_created_at || 0));
    setResults(combined);
    setLoading(false);
    setAskedQuestion(q);
  }, []);

  const runSearch = (e) => {
    e?.preventDefault();
    performSearch(query.trim());
  };

  return (
    <>
      <div className="filters-bar">
        <form onSubmit={runSearch} className="search-wrap" style={{ flex: 1 }}>
          <Search size={16} className="search-icon" />
          <input
            className="search-input"
            placeholder="Ask a question or search JW Library and Bear notes..."
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          {query && (
            <button type="button" className="icon-btn small" onClick={() => { setQuery(''); setResults(null); }}>
              <X size={14} />
            </button>
          )}
        </form>
        <button className="btn-secondary small" onClick={() => setShowHistory(true)}><History size={14} /> History</button>
      </div>
      <main className="contacts-list">
        <AIAnswerCard
          question={askedQuestion}
          resumeSession={resumeSession}
          onResumed={() => setResumeSession(null)}
          onNavigateToNote={onNavigateToNote}
        />
        {loading ? (
          <div className="loading">Searching...</div>
        ) : results === null ? (
          <div className="empty-state">
            <Search size={48} />
            <h3>Search everything</h3>
            <p>Ask a question or search across your JW Library notes and Bear talk notes together.</p>
          </div>
        ) : results.length === 0 ? (
          <div className="empty-state">
            <Search size={48} />
            <h3>No note matches</h3>
            <p>No notes matched, but check the research answer above.</p>
          </div>
        ) : (
          <div className="visits-list">
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 4 }}>
              {results.length} note result{results.length !== 1 ? 's' : ''}
            </p>
            {results.map(r => (
              <SearchResultCard
                key={`${r.source}-${r.id}`}
                result={r}
                onEdit={r.source === 'bear' ? () => onNavigateToNote({ table: 'bear_notes', id: r.id, title: r.title }) : null}
              />
            ))}
          </div>
        )}
      </main>

      {showHistory && (
        <Modal title="Research History" onClose={() => setShowHistory(false)}>
          <ResearchHistoryList onSelect={(s) => { setResumeSession(s); setShowHistory(false); }} />
        </Modal>
      )}
    </>
  );
}

function MinistryTracker() {
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('darkMode') !== 'false');
  const [palette, setPalette] = useState(() => localStorage.getItem('palette') || 'terracotta');
  const [tab, setTab] = useState('contacts');
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [territoryFilter, setTerritoryFilter] = useState('all');
  const [territories, setTerritories] = useState([]);
  const [selectedContact, setSelectedContact] = useState(null);
  const [showAddContact, setShowAddContact] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [highlightNote, setHighlightNote] = useState(null); // { table, id, title } | null

  // A note-reference chip in the research assistant's answer (or the Edit
  // button on a Bear-sourced search result) calls this to jump to that note
  // — study_notes lives in its own tab, bear_notes in the Notes tab.
  const handleNavigateToNote = (ref) => {
    setTab(ref.table === 'study_notes' ? 'studyNotes' : 'notes');
    setHighlightNote(ref);
  };

  const handleExportBackup = async () => {
    setExporting(true);
    try {
      const [contactsRes, visitsRes, studyLogRes, studyNotesRes, bearNotesRes] = await Promise.all([
        supabase.from('contacts').select('*'),
        supabase.from('visits').select('*'),
        supabase.from('study_log').select('*'),
        supabase.from('study_notes').select('*'),
        supabase.from('bear_notes').select('*'),
      ]);
      const backup = {
        exported_at: new Date().toISOString(),
        contacts: contactsRes.data || [],
        visits: visitsRes.data || [],
        study_log: studyLogRes.data || [],
        study_notes: studyNotesRes.data || [],
        bear_notes: bearNotesRes.data || [],
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ministry-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    document.body.className = `${darkMode ? 'dark' : 'light'} palette-${palette}`;
    localStorage.setItem('darkMode', darkMode);
    localStorage.setItem('palette', palette);
    // Keep the PWA/Safari status-bar tint matching the actual page background
    // instead of a fixed color baked into index.html at build time.
    const themeColorTag = document.querySelector('meta[name="theme-color"]');
    if (themeColorTag) {
      const bg = getComputedStyle(document.body).getPropertyValue('--bg').trim();
      if (bg) themeColorTag.setAttribute('content', bg);
    }
  }, [darkMode, palette]);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('contacts')
      .select('*, visits(id)')
      .order('name');
    if (data) {
      const enriched = data.map(c => ({ ...c, visit_count: c.visits?.length || 0 }));
      setContacts(enriched);
      const terrs = [...new Set(enriched.map(c => c.territory).filter(Boolean))].sort();
      setTerritories(terrs);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadContacts(); }, [loadContacts]);

  const filtered = contacts.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.address?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || c.status === statusFilter;
    const matchTerritory = territoryFilter === 'all' || c.territory === territoryFilter;
    return matchSearch && matchStatus && matchTerritory;
  });

  const handleContactSave = (contact) => {
    setContacts(prev => {
      const idx = prev.findIndex(c => c.id === contact.id);
      const enriched = { ...contact, visit_count: contact.visit_count || 0 };
      if (idx >= 0) { const next = [...prev]; next[idx] = enriched; return next.sort((a,b) => a.name.localeCompare(b.name)); }
      return [...prev, enriched].sort((a,b) => a.name.localeCompare(b.name));
    });
    setShowAddContact(false);
  };

  const handleContactUpdate = (updated) => {
    setContacts(prev => {
      const idx = prev.findIndex(c => c.id === updated.id);
      if (idx >= 0) { const next = [...prev]; next[idx] = { ...next[idx], ...updated }; return next; }
      return prev;
    });
    setSelectedContact(updated);
  };

  const handleBack = (deleted) => {
    if (deleted) {
      setContacts(prev => prev.filter(c => c.id !== selectedContact.id));
    }
    setSelectedContact(null);
  };

  if (selectedContact) {
    return (
      <div className={`app ${darkMode ? 'dark' : 'light'}`}>
        <ContactDetail contact={selectedContact} onBack={handleBack} onUpdate={handleContactUpdate} darkMode={darkMode} />
      </div>
    );
  }

  return (
    <div className={`app ${darkMode ? 'dark' : 'light'}`}>
      <header className="app-header">
        <div className="header-left">
          <BookOpen size={22} className="header-icon" />
          <div>
            <h1 className="app-title">Ministry Tracker</h1>
            <p className="app-subtitle">{contacts.length} return visit{contacts.length !== 1 ? 's' : ''}</p>
          </div>
        </div>
        <div className="header-right">
          <div className="palette-picker" title="Color palette">
            <button
              type="button"
              className={`palette-swatch palette-swatch-terracotta ${palette === 'terracotta' ? 'active' : ''}`}
              onClick={() => setPalette('terracotta')}
              aria-label="Terracotta palette"
              title="Terracotta"
            />
            <button
              type="button"
              className={`palette-swatch palette-swatch-olive ${palette === 'olive' ? 'active' : ''}`}
              onClick={() => setPalette('olive')}
              aria-label="Olive palette"
              title="Olive"
            />
          </div>
          <button className="icon-btn" onClick={handleExportBackup} disabled={exporting} title="Download a backup of all data as JSON">
            <Download size={18} />
          </button>
          <button className="icon-btn" onClick={() => setDarkMode(d => !d)}>
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="icon-btn" onClick={() => supabase.auth.signOut()} title="Sign out">
            <LogOut size={18} />
          </button>
          {tab === 'contacts' && (
            <button className="btn-primary header-add-btn" onClick={() => setShowAddContact(true)}>
              <Plus size={16} /> <span>Add RV</span>
            </button>
          )}
        </div>
      </header>

      <div className="tabs-bar">
        <button className={`tab-btn ${tab === 'contacts' ? 'active' : ''}`} onClick={() => setTab('contacts')}>Return Visits</button>
        <button className={`tab-btn ${tab === 'studyLog' ? 'active' : ''}`} onClick={() => setTab('studyLog')}>Study Log</button>
        <button className={`tab-btn ${tab === 'studyNotes' ? 'active' : ''}`} onClick={() => setTab('studyNotes')}>Study Notes</button>
        <button className={`tab-btn ${tab === 'notes' ? 'active' : ''}`} onClick={() => setTab('notes')}>Notes</button>
        <button className={`tab-btn ${tab === 'letters' ? 'active' : ''}`} onClick={() => setTab('letters')}>Letters</button>
        <button className={`tab-btn ${tab === 'search' ? 'active' : ''}`} onClick={() => setTab('search')}>Search</button>
        <button className={`tab-btn ${tab === 'trades' ? 'active' : ''}`} onClick={() => setTab('trades')}>Trades</button>
      </div>

      {tab === 'contacts' && (
        <>
          <div className="filters-bar">
            <div className="search-wrap">
              <Search size={16} className="search-icon" />
              <input className="search-input" placeholder="Search by name or address..." value={search} onChange={e => setSearch(e.target.value)} />
              {search && <button className="icon-btn small" onClick={() => setSearch('')}><X size={14} /></button>}
            </div>
            <select className="filter-select" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              {Object.entries(STATUS_CONFIG).map(([val, cfg]) => <option key={val} value={val}>{cfg.label}</option>)}
            </select>
            {territories.length > 0 && (
              <select className="filter-select" value={territoryFilter} onChange={e => setTerritoryFilter(e.target.value)}>
                <option value="all">All Territories</option>
                {territories.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            )}
          </div>

          <main className="contacts-list">
            {loading ? (
              <div className="loading">Loading return visits...</div>
            ) : filtered.length === 0 ? (
              <div className="empty-state">
                <User size={48} />
                <h3>{contacts.length === 0 ? 'No return visits yet' : 'No results found'}</h3>
                <p>{contacts.length === 0 ? 'Add your first return visit to get started.' : 'Try adjusting your search or filters.'}</p>
                {contacts.length === 0 && <button className="btn-primary" onClick={() => setShowAddContact(true)}><Plus size={16} /> Add First Return Visit</button>}
              </div>
            ) : (
              filtered.map(c => <ContactCard key={c.id} contact={c} onClick={setSelectedContact} />)
            )}
          </main>

          {showAddContact && (
            <Modal title="Add New Return Visit" onClose={() => setShowAddContact(false)}>
              <ContactForm onSave={handleContactSave} onClose={() => setShowAddContact(false)} />
            </Modal>
          )}
        </>
      )}

      {tab === 'studyLog' && <StudyLogView />}
      {tab === 'studyNotes' && (
        <StudyNotesView
          highlightNote={highlightNote?.table === 'study_notes' ? highlightNote : null}
          onHighlighted={() => setHighlightNote(null)}
        />
      )}
      {tab === 'notes' && (
        <NotesView
          highlightNote={highlightNote?.table === 'bear_notes' ? highlightNote : null}
          onHighlighted={() => setHighlightNote(null)}
        />
      )}
      {tab === 'letters' && <LettersView />}
      {tab === 'search' && (
        <SearchView onNavigateToNote={handleNavigateToNote} />
      )}
      {tab === 'trades' && <TradesView />}
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSigningIn(true);
    setError('');
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err) setError(err.message);
    setSigningIn(false);
  };

  return (
    <div className="app" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
      <form onSubmit={handleSubmit} className="form" style={{ width: '100%', maxWidth: 320 }}>
        <h2 style={{ marginBottom: 4 }}>Ministry Tracker</h2>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>Sign in to continue.</p>
        {error && <div className="error-msg"><AlertCircle size={14} /> {error}</div>}
        <div className="form-row">
          <label>Email</label>
          <input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required />
        </div>
        <div className="form-row">
          <label>Password</label>
          <input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
        </div>
        <div className="form-actions">
          <button type="submit" className="btn-primary" disabled={signingIn} style={{ width: '100%' }}>
            {signingIn ? 'Signing in...' : 'Sign In'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = loading, null = signed out

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => setSession(newSession));
    return () => listener.subscription.unsubscribe();
  }, []);

  if (session === undefined) return null; // brief flash while the session is resolved
  if (!session) return <Login />;
  return <MinistryTracker />;
}
