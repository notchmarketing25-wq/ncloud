import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ltr, useI18n } from '../i18n';
import { useAll, type Item } from './kit';

type Hit = { key: string; kind: string; label: string; sub: string; to: string };

/** Ctrl/⌘+K (or the top-bar box): jump straight to a client, order, invoice, domain, hosting plan or ticket. */
export function QuickSearch() {
  const { t } = useI18n();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return <QuickInner t={t} nav={nav} q={q} setQ={setQ} open={open} setOpen={setOpen} asked={asked} setAsked={setAsked} input={input} />;
}

function QuickInner({ t, nav, q, setQ, open, setOpen, asked, setAsked, input }: { t: (a: string, e: string) => string; nav: (to: string) => void; q: string; setQ: (v: string) => void; open: boolean; setOpen: (v: boolean) => void; asked: boolean; setAsked: (v: boolean) => void; input: React.RefObject<HTMLInputElement> }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setAsked(true); setOpen(true); input.current?.focus(); } if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [input, setAsked, setOpen]);
  return (
    <div className="qs">
      <input ref={input} className="input qs-in" type="search" placeholder={t('بحث سريع… (Ctrl+K)', 'Quick search… (Ctrl+K)')} aria-label={t('بحث سريع', 'Quick search')} value={q} onFocus={() => { setAsked(true); setOpen(true); }} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
      {asked && open && q.trim().length > 0 && <Results t={t} q={q} go={(to) => { setOpen(false); setQ(''); nav(to); }} />}
    </div>
  );
}

function Results({ t, q, go }: { t: (a: string, e: string) => string; q: string; go: (to: string) => void }) {
  const { all } = useAll();
  const hits = useMemo<Hit[]>(() => {
    if (!all) return [];
    const n = q.trim().toLowerCase(); const out: Hit[] = [];
    const has = (...v: unknown[]) => v.some((x) => String(x ?? '').toLowerCase().includes(n));
    for (const u of all.users) if (has(u.name, u.email, (u as { phone?: string }).phone, (u as { company?: string }).company, (u as { no?: number }).no)) out.push({ key: 'u' + u.id, kind: t('عميل', 'Client'), label: u.name, sub: u.email, to: `/admin/users/${u.id}` });
    const add = (res: string, kind: string, label: (i: Item) => string, sub: (i: Item) => string, to: (i: Item) => string, ...f: string[]) => { for (const i of all.items[res] ?? []) if (has(...f.map((k) => i[k]))) out.push({ key: res + i.id, kind, label: label(i), sub: sub(i), to: to(i) }); };
    add('orders', t('طلب', 'Order'), (i) => String(i.number), (i) => String(i.summary ?? ''), () => '/admin/orders', 'number', 'summary', 'payRef');
    add('invoices', t('فاتورة', 'Invoice'), (i) => String(i.number), (i) => String(i.item ?? ''), (i) => `/admin/users/${i.uid}?tab=invoices`, 'number', 'item');
    add('domains', t('دومين', 'Domain'), (i) => String(i.name), (i) => String(i.status ?? ''), (i) => `/admin/domains/${i.id}`, 'name');
    add('hosting', t('استضافة', 'Hosting'), (i) => String(i.plan), (i) => String(i.domain ?? ''), (i) => `/admin/hosting/${i.id}`, 'plan', 'domain');
    add('websites', t('موقع', 'Website'), (i) => String(i.name), (i) => String(i.url ?? ''), (i) => `/admin/websites/${i.id}`, 'name', 'url');
    for (const k of all.tickets) if (has(k.subject)) out.push({ key: 't' + k.id, kind: t('تذكرة', 'Ticket'), label: k.subject, sub: k.status, to: '/admin/tickets' });
    return out.slice(0, 12);
  }, [all, q, t]);
  return (
    <ul className="qs-list" role="listbox">
      {!all && <li className="muted">…</li>}
      {all && hits.length === 0 && <li className="muted">{t('مفيش نتائج.', 'No results.')}</li>}
      {hits.map((h) => <li key={h.key}><button type="button" onMouseDown={(e) => { e.preventDefault(); go(h.to); }}><span className="tag">{h.kind}</span> <b>{h.label}</b> <Ltr><span className="muted">{h.sub}</span></Ltr></button></li>)}
    </ul>
  );
}
