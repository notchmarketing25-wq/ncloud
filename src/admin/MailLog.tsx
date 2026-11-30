import { useEffect, useState } from 'react';
import { Ltr, useI18n } from '../i18n';
import { api } from '../lib/api';
import { Modal, Page, Table } from '../ui';
import { errText } from './errors';
import { MailFrame } from './EmailDesign';
import { usePaged } from './pager';

export type MailRow = { id?: string; at: string; to: string; subject: string; ok: boolean; err: string };
type Full = MailRow & { from?: string; replyTo?: string; body?: string; html?: string; htmlKept?: boolean };

/** An email exactly as the system sent it: sender, recipient, date, subject and body. */
export function MailModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useI18n();
  const [m, setM] = useState<Full | null>(null);
  const [err, setErr] = useState('');
  const [view, setView] = useState<'html' | 'text'>('html');
  useEffect(() => { api<{ mail: Full }>('admin/mail-view', undefined, { id }).then((r) => setM(r.mail)).catch((e) => setErr(errText(e, t))); }, [id, t]);
  return (
    <Modal title={t('الإيميل', 'Email')} onClose={onClose} wide>
      {err && <div className="form-error" role="alert">{err}</div>}
      {!m && !err && <p className="muted">…</p>}
      {m && (
        <div className="mail-sheet">
          <h3>{m.subject}</h3>
          <dl className="kv">
            <div><dt>{t('من', 'From')}</dt><dd><Ltr>{m.from || '—'}</Ltr></dd></div>
            <div><dt>{t('إلى', 'To')}</dt><dd><Ltr>{m.to}</Ltr></dd></div>
            {m.replyTo && <div><dt>{t('الرد على', 'Reply-To')}</dt><dd><Ltr>{m.replyTo}</Ltr></dd></div>}
            <div><dt>{t('التاريخ', 'Date')}</dt><dd><Ltr>{m.at.slice(0, 19).replace('T', ' ')} UTC</Ltr></dd></div>
            <div><dt>{t('الحالة', 'Status')}</dt><dd>{m.ok ? <span className="tag ok">{t('اتبعت', 'Sent')}</span> : <span className="tag bad">{t('فشل', 'Failed')}: {m.err}</span>}</dd></div>
          </dl>
          {m.html && <div className="tabs mail-tabs"><button type="button" className={view === 'html' ? 'on' : ''} onClick={() => setView('html')}>{t('كما وصل للعميل', 'As the client sees it')}</button><button type="button" className={view === 'text' ? 'on' : ''} onClick={() => setView('text')}>{t('نص عادي', 'Plain text')}</button></div>}
          {m.html && view === 'html' ? <><MailFrame html={m.html} height={520} />{m.htmlKept === false && <p className="muted">{t('الإيميل ده قديم: المعروض بيتبني من نصه بالتصميم الحالي.', 'This email is older: the view is rebuilt from its text with the current design.')}</p>}</> : <pre className="mail-body" dir="auto">{m.body || t('(النص غير محفوظ للإيميل ده)', '(the text was not kept for this email)')}</pre>}
        </div>
      )}
    </Modal>
  );
}

/** Admin → Sent emails: everything the system emailed, newest first, each one openable. */
export function AdminEmails() {
  const { t } = useI18n();
  const [rows0, setRows] = useState<MailRow[] | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<{ log: MailRow[] }>('admin/mail-log').then((r) => setRows(r.log)).catch((e) => setErr(errText(e, t))); }, [t]);
  const list = (rows0 ?? []).filter((m) => !q.trim() || `${m.to} ${m.subject}`.toLowerCase().includes(q.trim().toLowerCase()));
  const { rows, pager } = usePaged(list, q);
  return (
    <Page title={t('الإيميلات المرسلة', 'Sent emails')}>
      {err && <div className="form-error" role="alert">{err}</div>}
      <div className="toolbar"><input className="input" style={{ maxWidth: 320 }} placeholder={t('ابحث بالعنوان أو الإيميل', 'Search subject or address')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <Table head={[t('التاريخ', 'Date'), t('إلى', 'To'), t('الموضوع', 'Subject'), t('الحالة', 'Status')]} empty={rows0 && list.length === 0 ? t('مفيش إيميلات.', 'No emails.') : undefined}>
        {rows.map((m, i) => (
          <tr key={m.id ?? i}>
            <td><Ltr>{m.at.slice(0, 16).replace('T', ' ')}</Ltr></td>
            <td><Ltr>{m.to}</Ltr></td>
            <td>{m.id ? <button className="link" onClick={() => setOpen(m.id!)}>{m.subject}</button> : m.subject}</td>
            <td>{m.ok ? <span className="tag ok">{t('اتبعت', 'Sent')}</span> : <span className="tag bad" title={m.err}>{t('فشل', 'Failed')}</span>}</td>
          </tr>
        ))}
      </Table>
      {pager}
      {open && <MailModal id={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}
