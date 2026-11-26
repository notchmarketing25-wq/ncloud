/** A ready-made, editable terms text generated from the company's own settings (a starting point: have it reviewed before relying on it). */
export type TermsInput = { name: string; country: string; email: string; lateFee?: { enabled?: boolean; type: 'percent' | 'fixed'; value: number; graceDays: number; repeatDays: number }; cur: string; suspendDays: number };

export function buildTerms(i: TermsInput): { ar: string; en: string } {
  const name = i.name || 'Notch';
  const lf = i.lateFee && i.lateFee.enabled !== false && i.lateFee.value > 0 ? i.lateFee : null;
  const feeAr = lf ? `إذا تأخر سداد أي فاتورة أكثر من ${lf.graceDays} يومًا بعد تاريخ استحقاقها، تُضاف غرامة تأخير قدرها ${lf.type === 'percent' ? lf.value + '% من المبلغ المتبقي' : lf.value + ' ' + i.cur}${lf.repeatDays > 0 ? ` وتتكرر كل ${lf.repeatDays} يومًا` : ''}.` : 'قد نضيف غرامة تأخير على الفواتير المتأخرة بعد إخطارك.';
  const feeEn = lf ? `If an invoice stays unpaid more than ${lf.graceDays} days after its due date, a late fee of ${lf.type === 'percent' ? lf.value + '% of the remaining balance' : lf.value + ' ' + i.cur} is added${lf.repeatDays > 0 ? ` and repeated every ${lf.repeatDays} days` : ''}.` : 'We may add a late fee to overdue invoices after notifying you.';
  const susAr = i.suspendDays > 0 ? `قد يُوقَف أي منتج بعد ${i.suspendDays} يومًا من استحقاق فاتورة تجديده دون سداد.` : 'قد نوقف الخدمة عند التأخر في السداد بعد إخطارك.';
  const susEn = i.suspendDays > 0 ? `A service may be suspended ${i.suspendDays} days after the due date of its unpaid renewal invoice.` : 'We may suspend a service for non-payment after notifying you.';
  const lawAr = i.country ? `تخضع هذه الشروط لقوانين ${i.country}.` : 'تخضع هذه الشروط للقوانين المعمول بها في بلد الشركة.';
  const lawEn = i.country ? `These terms are governed by the laws of ${i.country}.` : 'These terms are governed by the laws applicable in the company\'s country.';
  const contactAr = i.email ? `للتواصل: ${i.email}` : '';
  const contactEn = i.email ? `Contact: ${i.email}` : '';
  const ar = `الشروط والأحكام — ${name}

1. الخدمات
نقدّم خدمات الدومينات والاستضافة والبريد الإلكتروني وتصميم المواقع والسيرفرات حسب الباقة التي تطلبها. تُفعَّل الخدمة بعد تأكيد الدفع.

2. الحساب
أنت مسؤول عن صحة بياناتك وسرية كلمة المرور وكل نشاط يتم من حسابك. يجب أن تكون بيانات التسجيل صحيحة.

3. الأسعار والدفع
الأسعار المعروضة هي الأسعار المعتمدة وقت الطلب وقد تشمل الضرائب حسب الإعدادات. يتم السداد بإحدى وسائل الدفع المتاحة. ${feeAr}

4. التجديد
تُجدَّد الخدمات بنهاية مدتها، ونرسل لك تذكيرًا وفاتورة تجديد قبل الانتهاء. ${susAr} عدم التجديد قد يؤدي إلى فقدان الدومين أو البيانات.

5. الدومينات
تسجيل الدومين أو نقله يخضع لقواعد الجهة المسجِّلة (ICANN والمسجّل). رسوم تسجيل ونقل الدومينات غير قابلة للاسترداد بعد إتمام العملية.

6. الاستخدام المقبول
يُمنع استخدام الخدمات في أي نشاط مخالف للقانون أو إرسال بريد مزعج أو نشر برمجيات خبيثة أو انتهاك حقوق الغير. يحق لنا إيقاف الخدمة فورًا عند المخالفة.

7. الاسترداد
تُرد قيمة الخدمات غير المفعّلة عند إلغاء الطلب. الخدمات المفعّلة لا تُسترد قيمتها إلا بقرار من الإدارة وفق كل حالة.

8. النسخ الاحتياطي والمسؤولية
ننفّذ نسخًا احتياطية دورية، لكن تظل مسؤولية الاحتفاظ بنسخ من بياناتك عليك. لا نتحمل أي خسائر غير مباشرة، وتقتصر مسؤوليتنا على قيمة ما دفعته عن الخدمة المتأثرة.

9. الخصوصية
نستخدم بياناتك لتشغيل الخدمة والفوترة والدعم فقط ولا نشاركها مع طرف آخر إلا لتنفيذ الخدمة (مثل المسجّل ومزوّد الاستضافة) أو بحكم القانون.

10. التعديل والقانون
قد نحدّث هذه الشروط وسنطلب موافقتك عند أي تغيير جوهري. ${lawAr}
${contactAr}`.trim();
  const en = `Terms & Conditions — ${name}

1. Services
We provide domains, hosting, email, web design and servers according to the plan you order. A service is activated once payment is confirmed.

2. Your account
You are responsible for the accuracy of your details, the secrecy of your password and everything done from your account. Registration details must be correct.

3. Prices and payment
Listed prices are those valid when you order and may include taxes as configured. Payment is made by one of the available methods. ${feeEn}

4. Renewals
Services renew at the end of their term; we send a reminder and a renewal invoice before it ends. ${susEn} Not renewing may result in losing the domain or data.

5. Domains
Registering or transferring a domain is subject to the rules of the registry and registrar (ICANN). Domain registration and transfer fees are non-refundable once the operation is completed.

6. Acceptable use
Services must not be used for anything unlawful, for spam, for malware, or to infringe others' rights. We may suspend a service immediately in case of a breach.

7. Refunds
The price of a service that was not activated is refunded when the order is cancelled. Activated services are refunded only at our discretion, case by case.

8. Backups and liability
We take regular backups, but keeping copies of your data remains your responsibility. We are not liable for indirect losses, and our liability is limited to what you paid for the affected service.

9. Privacy
We use your data only to run the service, bill you and support you, and share it only to deliver the service (for example with the registrar and hosting provider) or when required by law.

10. Changes and law
We may update these terms and will ask for your acceptance after any material change. ${lawEn}
${contactEn}`.trim();
  return { ar, en };
}
