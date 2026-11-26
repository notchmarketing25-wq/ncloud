import { useI18n } from '../i18n';

export type LateFee = { mode?: 'default' | 'off' | 'custom'; enabled?: boolean; type: 'percent' | 'fixed'; value: number; graceDays: number; repeatDays: number; cap: number };
export const LATE_DEFAULT: LateFee = { enabled: true, type: 'percent', value: 5, graceDays: 7, repeatDays: 0, cap: 0 };

/** The late-fee rule: company default (Settings) or a client's own override (client profile). */
export function LateFeeEditor({ v, onChange, client, cur }: { v: LateFee; onChange: (v: LateFee) => void; client?: boolean; cur: string }) {
  const { t } = useI18n();
  const set = (p: Partial<LateFee>) => onChange({ ...v, ...p });
  const num = (k: 'value' | 'graceDays' | 'repeatDays' | 'cap', lab: string, help?: string) => (
    <div className="field"><label htmlFor={`lf-${k}`}>{lab}</label><input id={`lf-${k}`} className="input latin" type="number" min={0} step={k === 'value' || k === 'cap' ? '0.01' : '1'} value={v[k]} onChange={(e) => set({ [k]: Number(e.target.value) } as Partial<LateFee>)} />{help && <small className="muted">{help}</small>}</div>
  );
  const fields = (
    <>
      <div className="field"><label htmlFor="lf-type">{t('نوع الغرامة', 'Fee type')}</label><select id="lf-type" className="select" value={v.type} onChange={(e) => set({ type: e.target.value as LateFee['type'] })}><option value="percent">{t('نسبة من المتبقي (%)', 'Percent of the balance (%)')}</option><option value="fixed">{t(`مبلغ ثابت (${cur})`, `Fixed amount (${cur})`)}</option></select></div>
      {num('value', v.type === 'percent' ? t('النسبة %', 'Percent %') : t('المبلغ', 'Amount'))}
      {num('graceDays', t('مهلة (أيام بعد الاستحقاق)', 'Grace period (days after the due date)'), t('الغرامة بتتحسب بعد المهلة دي.', 'The fee is added after this many days.'))}
      {num('repeatDays', t('تكرار كل (أيام)', 'Repeat every (days)'), t('0 = مرة واحدة بس.', '0 = once only.'))}
      {num('cap', t('الحد الأقصى للغرامات', 'Maximum total fees'), t('0 = من غير حد.', '0 = no limit.'))}
    </>
  );
  if (client) {
    const mode = v.mode ?? 'default';
    return (
      <div className="set-fields">
        <div className="field" style={{ gridColumn: '1 / -1' }}><label htmlFor="lf-mode">{t('غرامة التأخير لهذا العميل', 'Late fees for this client')}</label>
          <select id="lf-mode" className="select" value={mode} onChange={(e) => set({ mode: e.target.value as LateFee['mode'] })}>
            <option value="default">{t('الافتراضي (من الإعدادات)', 'Company default (Settings)')}</option><option value="off">{t('من غير غرامات', 'No late fees')}</option><option value="custom">{t('إعدادات خاصة', 'Custom')}</option>
          </select></div>
        {mode === 'custom' && fields}
      </div>
    );
  }
  return (
    <div className="set-fields">
      <label className="check" style={{ gridColumn: '1 / -1' }}><input type="checkbox" checked={v.enabled !== false} onChange={(e) => set({ enabled: e.target.checked })} /> {t('احسب غرامة تأخير تلقائيًا على الفواتير المتأخرة', 'Charge a late fee automatically on overdue invoices')}</label>
      {v.enabled !== false && fields}
    </div>
  );
}
