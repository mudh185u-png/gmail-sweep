"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { AuditLog, CleaningRule, CleanupAction, CleanupKind, GmailMessage, RuleFrequency } from "@/lib/types";

type Dashboard = {
  account: { email: string };
  stats: { totalMessages: number; totalThreads: number; inboxMessages: number; unreadMessages: number; trashMessages: number };
  rules: CleaningRule[];
  audits: AuditLog[];
};

type DraftQuery = {
  kind: CleanupKind;
  olderThanDays: number;
  minSizeMb: number;
  sender: string;
  limit: number;
};

const actionText: Record<CleanupAction, string> = {
  ARCHIVE: "أرشفة",
  TRASH: "نقل إلى سلة المهملات",
  MARK_READ: "وضع علامة مقروء"
};

const kindText: Record<CleanupKind, string> = {
  PROMOTIONS: "رسائل العروض والتسويق",
  OLD_READ: "رسائل قديمة مقروءة",
  LARGE_ATTACHMENTS: "مرفقات كبيرة",
  SENDER: "مرسل محدد"
};

const frequencyText: Record<RuleFrequency, string> = {
  MANUAL: "يدوي فقط",
  DAILY: "يوميًا",
  WEEKLY: "أسبوعيًا"
};

const defaultQuery: DraftQuery = {
  kind: "PROMOTIONS",
  olderThanDays: 90,
  minSizeMb: 10,
  sender: "",
  limit: 25
};

function formatNumber(value: number) {
  return new Intl.NumberFormat("ar").format(value);
}

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " ك.ب";
  return (bytes / (1024 * 1024)).toFixed(1) + " م.ب";
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ar", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  } catch {
    throw new Error("\u062a\u0639\u0630\u0631 \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0628\u0627\u0644\u0645\u0648\u0642\u0639 \u0627\u0644\u0645\u062d\u0644\u064a. \u062a\u062d\u0642\u0642 \u0645\u0646 \u0623\u0646\u0647 \u064a\u0639\u0645\u0644 \u0639\u0644\u0649 \u0627\u0644\u0645\u0646\u0641\u0630 3105.");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error ?? "تعذر إكمال الطلب.");
  return payload as T;
}

export default function Home() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [query, setQuery] = useState<DraftQuery>(defaultQuery);
  const [preview, setPreview] = useState<{ messages: GmailMessage[]; resultSizeEstimate: number; gmailSearch: string } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [action, setAction] = useState<CleanupAction>("ARCHIVE");
  const [ruleName, setRuleName] = useState("");
  const [frequency, setFrequency] = useState<RuleFrequency>("WEEKLY");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const visibleSelection = useMemo(() => new Set(selected), [selected]);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const data = await request<Dashboard>("/api/dashboard");
      setDashboard(data);
      setError("");
    } catch (caught) {
      setDashboard(null);
      const message = caught instanceof Error ? caught.message : "تعذر تحميل الحساب.";
      if (message !== "يجب ربط حساب Gmail أولًا.") setError(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("error")) setError(params.get("error") ?? "");
    void loadDashboard();
  }, []);

  const updateQuery = (field: keyof DraftQuery, value: string) => {
    setQuery((previous) => ({
      ...previous,
      [field]: field === "kind" || field === "sender" ? value : Number(value)
    }) as DraftQuery);
  };

  const previewCleanup = async () => {
    setWorking(true);
    setError("");
    try {
      const data = await request<{ messages: GmailMessage[]; resultSizeEstimate: number; gmailSearch: string }>("/api/preview", {
        method: "POST",
        body: JSON.stringify({ query })
      });
      setPreview(data);
      setSelected(data.messages.map((message) => message.id));
      setNotice("هذه معاينة فقط. لم يتم تعديل أي رسالة.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذرت المعاينة.");
    } finally {
      setWorking(false);
    }
  };

  const executeSelected = async () => {
    if (!selected.length) {
      setError("اختر رسالة واحدة على الأقل.");
      return;
    }
    const confirmation = action === "TRASH"
      ? "سيتم نقل الرسائل المختارة إلى سلة المهملات ويمكن استرجاعها من سجل العمليات. هل تريد المتابعة؟"
      : "هل تريد تنفيذ هذا الإجراء على الرسائل المختارة؟";
    if (!window.confirm(confirmation)) return;
    setWorking(true);
    setError("");
    try {
      const result = await request<{ completed: number; failures: Array<{ id: string; reason: string }> }>("/api/execute", {
        method: "POST",
        body: JSON.stringify({ messageIds: selected, action, confirmed: true })
      });
      setNotice("اكتمل تنفيذ الإجراء على " + formatNumber(result.completed) + " رسالة.");
      if (result.failures.length) setError("تعذر تنفيذ الإجراء على " + result.failures.length + " رسالة.");
      setPreview(null);
      setSelected([]);
      await loadDashboard();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذر تنفيذ الإجراء.");
    } finally {
      setWorking(false);
    }
  };

  const createRule = async (event: FormEvent) => {
    event.preventDefault();
    setWorking(true);
    try {
      await request("/api/rules", {
        method: "POST",
        body: JSON.stringify({
          name: ruleName || kindText[query.kind],
          query,
          action,
          frequency
        })
      });
      setRuleName("");
      setNotice("تم إنشاء القاعدة. لن تعمل تلقائيًا إلا عبر المشغّل المجدول.");
      await loadDashboard();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذر إنشاء القاعدة.");
    } finally {
      setWorking(false);
    }
  };

  const toggleRule = async (rule: CleaningRule) => {
    setWorking(true);
    try {
      await request("/api/rules/" + rule.id, {
        method: "PATCH",
        body: JSON.stringify({ enabled: !rule.enabled })
      });
      await loadDashboard();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذر تعديل القاعدة.");
    } finally {
      setWorking(false);
    }
  };

  const runRule = async (rule: CleaningRule) => {
    if (!window.confirm("سيتم تنفيذ القاعدة الآن على رسائل Gmail المطابقة. هل تريد المتابعة؟")) return;
    setWorking(true);
    try {
      const result = await request<{ completed: number }>("/api/rules/" + rule.id + "/run", { method: "POST" });
      setNotice("نفذت القاعدة على " + formatNumber(result.completed) + " رسالة جديدة.");
      await loadDashboard();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذر تشغيل القاعدة.");
    } finally {
      setWorking(false);
    }
  };

  const undo = async (audit: AuditLog) => {
    setWorking(true);
    try {
      await request("/api/audit/" + audit.id + "/undo", { method: "POST" });
      setNotice("تم استرجاع العملية.");
      await loadDashboard();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذر الاسترجاع.");
    } finally {
      setWorking(false);
    }
  };

  const logout = async () => {
    await request("/api/auth/logout", { method: "POST" });
    setDashboard(null);
    setPreview(null);
    setNotice("");
  };

  if (loading) {
    return <main className="loading-screen"><div className="spinner" /><p>يتم تجهيز لوحة البريد…</p></main>;
  }

  if (!dashboard) {
    return (
      <main className="onboarding">
        <div className="brand"><span className="brand-mark">✦</span> Gmail Sweep</div>
        <section className="welcome-card">
          <p className="eyebrow">تنظيف منظم وآمن</p>
          <h1>رتّب بريدك بدون أن تخاطر برسائلك المهمة.</h1>
          <p className="lead">يعرض لك التطبيق ما سيحدث أولًا، ثم ينفذ الأرشفة أو النقل إلى سلة المهملات بعد موافقتك. لا يوجد حذف نهائي.</p>
          <a className="button primary" href="/api/auth/google">ربط حساب Gmail</a>
          {error && <p className="alert error">{error}</p>}
          <div className="safety-grid">
            <div><span>◎</span><strong>صلاحية واضحة</strong><small>تمنح Google الوصول بنفسك.</small></div>
            <div><span>↶</span><strong>استرجاع</strong><small>كل عملية تظهر في سجل قابل للاسترجاع.</small></div>
            <div><span>◌</span><strong>لا حذف نهائي</strong><small>النقل للمهملات هو أقصى إجراء متاح.</small></div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">✦</span> Gmail Sweep</div>
        <div className="account"><span className="status-dot" />{dashboard.account.email}<button className="text-button" onClick={() => void logout()}>فصل</button></div>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">لوحة التحكم</p>
          <h1>صندوق بريد أخف، دون مفاجآت.</h1>
          <p>ابدأ بمعاينة دقيقة، ثم حوّل التنظيف المتكرر إلى قاعدة آمنة.</p>
        </div>
        <div className="safe-badge">↶ كل إجراء مسجل وقابل للاسترجاع</div>
      </section>

      {notice && <p className="alert success">{notice}</p>}
      {error && <p className="alert error">{error}</p>}

      <section className="stats">
        <Stat label="إجمالي الرسائل" value={dashboard.stats.totalMessages} />
        <Stat label="في البريد الوارد" value={dashboard.stats.inboxMessages} />
        <Stat label="غير مقروء" value={dashboard.stats.unreadMessages} emphasis />
        <Stat label="في سلة المهملات" value={dashboard.stats.trashMessages} />
      </section>

      <section className="workspace">
        <div className="panel cleanup-panel">
          <div className="panel-heading">
            <div><p className="eyebrow">مركز التنظيف</p><h2>عاين قبل أي تغيير</h2></div>
            <span className="step">1</span>
          </div>
          <div className="form-grid">
            <label>نوع البحث
              <select value={query.kind} onChange={(event) => updateQuery("kind", event.target.value)}>
                <option value="PROMOTIONS">رسائل العروض والتسويق</option>
                <option value="OLD_READ">رسائل قديمة مقروءة (غير مميزة)</option>
                <option value="LARGE_ATTACHMENTS">رسائل بمرفقات كبيرة</option>
                <option value="SENDER">رسائل من مرسل محدد</option>
              </select>
            </label>
            <label>أقدم من
              <input type="number" min="1" max="3650" value={query.olderThanDays} onChange={(event) => updateQuery("olderThanDays", event.target.value)} />
              <small>يومًا</small>
            </label>
            {query.kind === "LARGE_ATTACHMENTS" && <label>أكبر من
              <input type="number" min="1" max="1000" value={query.minSizeMb} onChange={(event) => updateQuery("minSizeMb", event.target.value)} />
              <small>ميغابايت</small>
            </label>}
            {query.kind === "SENDER" && <label className="wide">البريد أو النطاق
              <input placeholder="newsletter@example.com" value={query.sender} onChange={(event) => updateQuery("sender", event.target.value)} />
            </label>}
            <label>حد المعاينة
              <input type="number" min="1" max="100" value={query.limit} onChange={(event) => updateQuery("limit", event.target.value)} />
              <small>رسالة</small>
            </label>
          </div>
          <button className="button primary" disabled={working} onClick={() => void previewCleanup()}>{working ? "جارٍ المعالجة…" : "معاينة الرسائل المطابقة"}</button>
        </div>

        <div className="panel rules-panel">
          <div className="panel-heading"><div><p className="eyebrow">قواعد الأتمتة</p><h2>نظافة مستمرة</h2></div><span className="step">2</span></div>
          <form onSubmit={(event) => void createRule(event)}>
            <label>اسم القاعدة
              <input placeholder={kindText[query.kind]} value={ruleName} onChange={(event) => setRuleName(event.target.value)} />
            </label>
            <div className="form-grid compact">
              <label>الإجراء
                <select value={action} onChange={(event) => setAction(event.target.value as CleanupAction)}>
                  <option value="ARCHIVE">أرشفة</option>
                  <option value="TRASH">نقل إلى سلة المهملات</option>
                  <option value="MARK_READ">وضع علامة مقروء</option>
                </select>
              </label>
              <label>التكرار
                <select value={frequency} onChange={(event) => setFrequency(event.target.value as RuleFrequency)}>
                  <option value="MANUAL">يدوي فقط</option>
                  <option value="DAILY">يوميًا</option>
                  <option value="WEEKLY">أسبوعيًا</option>
                </select>
              </label>
            </div>
            <button className="button secondary" disabled={working} type="submit">حفظ قاعدة من هذا البحث</button>
          </form>
          <p className="tiny-note">القواعد الجديدة لا تحذف نهائيًا، ولا تكرر معالجة الرسالة نفسها عبر القاعدة ذاتها.</p>
        </div>
      </section>

      {preview && <section className="panel preview-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">نتيجة المعاينة</p><h2>{formatNumber(preview.resultSizeEstimate)} رسالة مطابقة</h2><small>بحث Gmail: {preview.gmailSearch}</small></div>
          <div className="selection-count">{formatNumber(selected.length)} محددة</div>
        </div>
        {!preview.messages.length ? <p className="empty">لا توجد رسائل مطابقة لهذه الشروط.</p> : <>
          <div className="message-list">
            {preview.messages.map((message) => <label className="message-row" key={message.id}>
              <input type="checkbox" checked={visibleSelection.has(message.id)} onChange={() => setSelected((previous) => previous.includes(message.id) ? previous.filter((id) => id !== message.id) : [...previous, message.id])} />
              <div className="message-main"><strong>{message.subject}</strong><span>{message.from}</span><small>{message.snippet}</small></div>
              <div className="message-meta"><span>{formatSize(message.sizeEstimate)}</span><small>{formatDate(message.date)}</small></div>
            </label>)}
          </div>
          <div className="execute-bar">
            <select value={action} onChange={(event) => setAction(event.target.value as CleanupAction)}>
              <option value="ARCHIVE">أرشفة المختار</option>
              <option value="TRASH">نقل المختار إلى سلة المهملات</option>
              <option value="MARK_READ">تعليم المختار كمقروء</option>
            </select>
            <button className="button primary" disabled={working || !selected.length} onClick={() => void executeSelected()}>تنفيذ على {formatNumber(selected.length)} رسالة</button>
          </div>
        </>}
      </section>}

      <section className="lower-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">القواعد المحفوظة</p><h2>التنظيف المجدول</h2></div><span className="count-pill">{dashboard.rules.length}</span></div>
          {!dashboard.rules.length ? <p className="empty">أنشئ أول قاعدة باستخدام إعدادات مركز التنظيف.</p> :
            <div className="rule-list">{dashboard.rules.map((rule) => <div className="rule-row" key={rule.id}>
              <div><strong>{rule.name}</strong><span>{kindText[rule.query.kind]} · {actionText[rule.action]} · {frequencyText[rule.frequency]}</span><small>{rule.enabled ? "مفعّلة" : "موقوفة"}{rule.lastRunAt ? " · آخر تشغيل " + formatDate(rule.lastRunAt) : ""}</small></div>
              <div className="row-actions"><button className="mini-button" disabled={working} onClick={() => void runRule(rule)}>تشغيل الآن</button><button className="toggle" aria-label="تفعيل أو إيقاف القاعدة" onClick={() => void toggleRule(rule)} data-on={rule.enabled} /></div>
            </div>)}</div>}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">سجل العمليات</p><h2>استرجاع عند الحاجة</h2></div><span className="count-pill">{dashboard.audits.length}</span></div>
          {!dashboard.audits.length ? <p className="empty">ستظهر هنا كل عملية تنظيف فور تنفيذها.</p> :
            <div className="audit-list">{dashboard.audits.map((audit) => <div className="audit-row" key={audit.id}>
              <div><strong>{actionText[audit.action]}</strong><span>رسالة {audit.messageId.slice(-8)}</span><small>{formatDate(audit.createdAt)}</small></div>
              {!audit.undoneAt ? <button className="mini-button" disabled={working} onClick={() => void undo(audit)}>استرجاع</button> : <span className="restored">تم الاسترجاع</span>}
            </div>)}</div>}
        </section>
      </section>
    </main>
  );
}

function Stat({ label, value, emphasis = false }: { label: string; value: number; emphasis?: boolean }) {
  return <div className={"stat-card" + (emphasis ? " emphasis" : "")}><span>{label}</span><strong>{formatNumber(value)}</strong></div>;
}
