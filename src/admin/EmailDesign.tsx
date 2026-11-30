import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { post } from '../lib/api';

export type EmailDesign = { enabled: boolean; accent: string; header: string; footer: string; dark: boolean };
export const DESIGN_DEFAULT: EmailDesign = { enabled: true, accent: '', header: '', footer: '', dark: false };

/** The email as the client receives it. Sandboxed: nothing inside can run scripts or load the panel. */
export function MailFrame({ html, height = 560 }: { html: string; height?: number }) {
  if (!html) return <div className="mail-frame" style={{ height }} />;
  return <iframe title="email" className="mail-frame" sandbox="" srcDoc={html} style={{ height }} />;
}

/** Settings → Email design: colours, header and footer of every email the system sends, with a live preview. */
export function EmailDesignEditor({ v, onChange }: { v: EmailDesign; onChange: (v: EmailDesign) => void }) {
  const { t } = useI18n();
  const [html, setHtml] = useState('');
  const [sample, setSample] = useState<'ar' | 'en'>('ar');
  useEffect(() => {
    const body = sample === 'ar'
      ? { subject: 'فاتورة INV-1001 — 1500 جنيه', text: 'أهلاً منى،\n\nفاتورة INV-1001 بقيمة 1500 جنيه (استضافة بيزنس)، تستحق في 2026-12-15.\n\nافتح الفاتورة وادفعها من هنا: https://example.com/#/portal/invoices/abc\n\nشكرًا لك.' }
      : { subject: 'Invoice INV-1001 — 1500 EGP', text: 'Hello Mona,\n\nInvoice INV-1001 for 1500 EGP (Business hosting), due 2026-12-15.\n\nView it and pay here: https://example.com/#/portal/invoices/abc\n\nThank you.' };
    const h = window.setTimeout(() => { void post<{ html: string }>('admin/mail-preview', { ...body, design: v }).then((r) => setHtml(r.html)).catch(() => undefined); }, 300);
    return () => window.clearTimeout(h);
  }, [v, sample]);
  const set = (p: Partial<EmailDesign>) => onChange({ ...v, ...p });
  return (
    <div className="ed">
      <div className="ed-form">
        <label className="check"><input type="checkbox" checked={v.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> {t('ابعت الإيميلات بتصميم الشركة (HTML) مع نسخة نصية', 'Send emails with the branded design (HTML) plus a plain-text copy')}</label>
        <div className="field"><label htmlFor="ed-ac">{t('لون الأزرار والخط العلوي', 'Accent colour (buttons and top line)')}</label>
          <div className="row-actions"><input id="ed-ac" className="input latin" dir="ltr" placeholder="#c8f03c" maxLength={7} value={v.accent} onChange={(e) => set({ accent: e.target.value })} /><input type="color" aria-label={t('اختار لون', 'Pick a colour')} value={/^#[0-9a-fA-F]{6}$/.test(v.accent) ? v.accent : '#c8f03c'} onChange={(e) => set({ accent: e.target.value })} /></div>
          <small className="muted">{t('فاضي = لون الهوية الافتراضي.', 'Empty = the default brand volt.')}</small></div>
        <div className="field"><label htmlFor="ed-h">{t('نص الهيدر (لو مفيش لوجو)', 'Header text (when there is no logo)')}</label><input id="ed-h" className="input" maxLength={80} value={v.header} onChange={(e) => set({ header: e.target.value })} placeholder={t('اسم الشركة', 'Company name')} />
          <small className="muted">{t('اللوجو بيتاخد من الهوية البصرية.', 'The logo comes from Branding.')}</small></div>
        <div className="field"><label htmlFor="ed-f">{t('نص الفوتر', 'Footer text')}</label><textarea id="ed-f" className="textarea" rows={3} maxLength={600} value={v.footer} onChange={(e) => set({ footer: e.target.value })} placeholder={t('اسم الشركة · الإيميل · الهاتف', 'Company · email · phone')} /></div>
        <label className="check"><input type="checkbox" checked={v.dark} onChange={(e) => set({ dark: e.target.checked })} /> {t('خلفية داكنة', 'Dark theme')}</label>
      </div>
      <div className="ed-prev">
        <div className="tabs"><button type="button" className={sample === 'ar' ? 'on' : ''} onClick={() => setSample('ar')}>{t('مثال عربي', 'Arabic sample')}</button><button type="button" className={sample === 'en' ? 'on' : ''} onClick={() => setSample('en')}>{t('مثال إنجليزي', 'English sample')}</button></div>
        <MailFrame html={html} height={620} />
      </div>
    </div>
  );
}
