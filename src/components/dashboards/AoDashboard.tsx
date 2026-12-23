import React, { useCallback, useEffect, useState } from 'react';
import {
  CreditCard,
  Download,
  FileBarChart2,
  LayoutDashboard,
  Search,
} from 'lucide-react';
import { PortalShell, type NavItem } from '../PortalShell.tsx';
import {
  EmptyState,
  FeedbackBanner,
  MetricStrip,
  ModalDialog,
  PageHeader,
  SkeletonRows,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiFetch, downloadCsv, formatCurrencyINR, formatDateShort } from '../../lib/api.ts';
import type { AuthUser } from '../../types.ts';

interface FeeSummary {
  total_billed: number;
  total_collected: number;
  total_pending: number;
  paid_count: number;
  partial_count: number;
  pending_count: number;
}

interface DeptFeeRow {
  code: string;
  name: string;
  student_count: number;
  billed: number;
  collected: number;
  pending: number;
}

interface StudentFeeRecord {
  id: number;
  student_id: number;
  academic_term: string;
  tuition_fee: number;
  exam_fee: number;
  lab_fee: number;
  total_fee: number;
  amount_paid: number;
  balance_due: number;
  due_date: string;
  status: 'Paid' | 'Partial' | 'Pending';
  last_payment_date: string | null;
  receipt_no: string | null;
  roll_number: string;
  year_of_study: number;
  semester: number;
  section: string;
  full_name: string;
  email: string;
  department_code: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Fee Overview', icon: LayoutDashboard },
  { id: 'records', label: 'Student Fee Records', icon: CreditCard },
  { id: 'reports', label: 'Fee Reports', icon: FileBarChart2 },
];

export function AoDashboard({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [tab, setTab] = useState('overview');
  const [summary, setSummary] = useState<FeeSummary | null>(null);
  const [byDept, setByDept] = useState<DeptFeeRow[]>([]);
  const [records, setRecords] = useState<StudentFeeRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Payment Modal
  const [activeRecord, setActiveRecord] = useState<StudentFeeRecord | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');

  const loadFees = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      const res = await apiFetch<{
        summary: FeeSummary;
        byDepartment: DeptFeeRow[];
        records: StudentFeeRecord[];
      }>(`/api/ao/fees?${qs.toString()}`);
      setSummary(res.summary);
      setByDept(res.byDepartment);
      setRecords(res.records);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Unable to load fee records.' });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    loadFees();
  }, [loadFees]);

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRecord) return;
    const numeric = Number(paymentAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setFeedback({ type: 'error', message: 'Enter a valid positive payment amount.' });
      return;
    }
    try {
      const res = await apiFetch<{ receiptNo: string; status: string }>(
        `/api/ao/fees/${activeRecord.id}/payment`,
        {
          method: 'PATCH',
          body: JSON.stringify({ amount: numeric }),
        }
      );
      setActiveRecord(null);
      setPaymentAmount('');
      setFeedback({
        type: 'success',
        message: `Payment of ${formatCurrencyINR(numeric)} recorded (Receipt: ${res.receiptNo}, Status: ${res.status}).`,
      });
      loadFees();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to record payment.' });
    }
  }

  function exportLedgerCsv() {
    const rows: Array<Array<string | number | null>> = [
      ['Roll Number', 'Student Name', 'Department', 'Term', 'Total Fee', 'Amount Paid', 'Balance Due', 'Status', 'Receipt No', 'Last Payment'],
      ...records.map((r) => [
        r.roll_number,
        r.full_name,
        r.department_code,
        r.academic_term,
        r.total_fee,
        r.amount_paid,
        r.balance_due,
        r.status,
        r.receipt_no ?? '',
        r.last_payment_date ?? '',
      ]),
    ];
    downloadCsv('student_fee_report.csv', rows);
  }

  const collectionRate =
    summary && summary.total_billed > 0
      ? Math.round((summary.total_collected / summary.total_billed) * 1000) / 10
      : 0;

  return (
    <PortalShell
      user={user}
      navItems={NAV_ITEMS}
      activeTab={tab}
      onTabChange={setTab}
      onLogout={onLogout}
    >
      <div className="space-y-6">
        {feedback && (
          <FeedbackBanner
            type={feedback.type}
            message={feedback.message}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {loading && !summary ? <SkeletonRows rows={5} /> : null}

        {summary && tab === 'overview' && (
          <>
            <PageHeader
              title="Administrative Office — Fees Overview"
              description="Consolidated tuition, lab, and examination fee collection summary for 2026–27."
              actions={
                <button
                  type="button"
                  onClick={exportLedgerCsv}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  Export Fee Report
                </button>
              }
            />

            <MetricStrip
              items={[
                { label: 'Total Fee Billed', value: formatCurrencyINR(summary.total_billed), detail: 'Across all departments' },
                { label: 'Total Collected', value: formatCurrencyINR(summary.total_collected), detail: `${collectionRate}% collection rate`, tone: 'positive' },
                { label: 'Pending Dues', value: formatCurrencyINR(summary.total_pending), detail: `${summary.partial_count + summary.pending_count} accounts open`, tone: summary.total_pending > 0 ? 'warning' : 'positive' },
                { label: 'Fully Paid Students', value: summary.paid_count, detail: `${summary.partial_count} partial · ${summary.pending_count} unpaid` },
              ]}
            />

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Department-wise Collection Breakdown</h2>
                <button
                  type="button"
                  onClick={() => setTab('records')}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  Open Student Ledger
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Department</th>
                      <th className="px-5 py-3 text-right">Students</th>
                      <th className="px-5 py-3 text-right">Billed</th>
                      <th className="px-5 py-3 text-right">Collected</th>
                      <th className="px-5 py-3 text-right">Pending</th>
                      <th className="px-5 py-3 w-48">Collected %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {byDept.map((d) => {
                      const pct = d.billed > 0 ? Math.round((d.collected / d.billed) * 100) : 0;
                      return (
                        <tr key={d.code}>
                          <td className="px-5 py-3.5">
                            <div className="font-medium text-slate-900">{d.name}</div>
                            <div className="text-xs font-mono text-slate-500">{d.code}</div>
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-700">{d.student_count}</td>
                          <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-900">{formatCurrencyINR(d.billed)}</td>
                          <td className="px-5 py-3.5 text-right font-mono tabular-nums text-emerald-700">{formatCurrencyINR(d.collected)}</td>
                          <td className="px-5 py-3.5 text-right font-mono tabular-nums text-amber-700">{formatCurrencyINR(d.pending)}</td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                                <div className="h-full bg-blue-700 rounded-full" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-xs font-mono tabular-nums w-9 text-right">{pct}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {(tab === 'records' || tab === 'reports') && (
          <>
            <PageHeader
              title={tab === 'reports' ? 'Fee Reports & Export' : 'Student Fee Records'}
              description={
                tab === 'reports'
                  ? 'Generate filtered CSV fee statements for audit and office follow-up.'
                  : 'Search by roll number or student name, inspect dues, and record fee payments.'
              }
              actions={
                <button
                  type="button"
                  onClick={exportLedgerCsv}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  Download CSV Report
                </button>
              }
            />

            <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <div className="inline-flex p-1 bg-slate-200/70 rounded-lg gap-1 self-start">
                {['ALL', 'Paid', 'Partial', 'Pending'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'ALL' ? 'All Records' : st}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search student by roll number (e.g. CS2402)..."
                  className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {records.length === 0 ? (
              <EmptyState
                title="No matching fee records"
                description="Try another roll number or select All Records."
              />
            ) : (
              <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Roll No.</th>
                      <th className="px-5 py-3">Student</th>
                      <th className="px-5 py-3 text-right">Total Fee</th>
                      <th className="px-5 py-3 text-right">Paid</th>
                      <th className="px-5 py-3 text-right">Pending</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Receipt</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {records.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-blue-700">{rec.roll_number}</td>
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-slate-900">{rec.full_name}</div>
                          <div className="text-xs text-slate-500">{rec.department_code} · Sem {rec.semester}</div>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-900">
                          {formatCurrencyINR(rec.total_fee)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono tabular-nums text-emerald-700">
                          {formatCurrencyINR(rec.amount_paid)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono tabular-nums font-medium text-slate-900">
                          {formatCurrencyINR(rec.balance_due)}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusText
                            label={rec.status}
                            tone={rec.status === 'Paid' ? 'positive' : rec.status === 'Partial' ? 'warning' : 'danger'}
                          />
                        </td>
                        <td className="px-5 py-3.5 text-xs font-mono text-slate-500">
                          {rec.receipt_no ? (
                            <div>
                              <div className="text-slate-700">{rec.receipt_no}</div>
                              <div>{formatDateShort(rec.last_payment_date)}</div>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {rec.balance_due > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveRecord(rec);
                                setPaymentAmount(String(rec.balance_due));
                              }}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
                            >
                              Record Payment
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Settled</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* Record Payment Modal */}
      <ModalDialog
        open={Boolean(activeRecord)}
        title="Record Fee Payment"
        subtitle={activeRecord ? `${activeRecord.full_name} · ${activeRecord.roll_number}` : undefined}
        onClose={() => setActiveRecord(null)}
      >
        {activeRecord && (
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <dl className="p-4 bg-slate-50 rounded-lg space-y-1.5 text-xs border border-slate-200">
              <div className="flex justify-between">
                <dt className="text-slate-600">Total Fee</dt>
                <dd className="font-mono text-slate-900">{formatCurrencyINR(activeRecord.total_fee)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Already Paid</dt>
                <dd className="font-mono text-emerald-700">{formatCurrencyINR(activeRecord.amount_paid)}</dd>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-200 font-semibold">
                <dt className="text-slate-900">Remaining Balance</dt>
                <dd className="font-mono text-slate-900">{formatCurrencyINR(activeRecord.balance_due)}</dd>
              </div>
            </dl>
            <div>
              <label htmlFor="payment-amt" className="block text-xs font-medium text-slate-700 mb-1.5">
                Payment Amount (INR)
              </label>
              <input
                id="payment-amt"
                required
                type="number"
                min={1}
                max={activeRecord.balance_due}
                step="1"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveRecord(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                Confirm Payment
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </PortalShell>
  );
}
