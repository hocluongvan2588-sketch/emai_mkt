'use client';

import { useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import type { LeadRoleType } from '@/lib/types';
import {
  buildLead,
  CSV_TEMPLATE,
  findHeaderRow,
  IMPORT_FIELDS,
  ImportField,
  isValidEmail,
  LeadInput,
  mapHeaders,
  resolveImportRow,
} from '@/lib/lead-import';

const CHUNK_SIZE = 500;
const MAX_ROWS = 20000;

type Stage = 'pick' | 'preview' | 'importing' | 'done';

interface ParsedRow {
  /** Dữ liệu đã gộp trường phụ, đúng dạng gửi lên API. */
  raw: Partial<Record<keyof LeadInput, string>>;
  lead: LeadInput;
  problem: 'invalid_email' | 'duplicate' | null;
}

interface Result {
  inserted: number;
  updated: number;
  skipped: number;
  failed: number;
}

/** Bảng dữ liệu đọc từ file: tên cột và các dòng (mỗi dòng là map tên cột -> giá trị). */
interface Table {
  headers: string[];
  rows: Record<string, string>[];
}

/** Từ mảng 2 chiều, tìm dòng tên cột rồi dựng bảng. Bỏ dòng trống hoàn toàn. */
function toTable(grid: string[][]): Table {
  const headerIdx = findHeaderRow(grid);
  const seen = new Map<string, number>();
  const headers = (grid[headerIdx] || []).map((h, i) => {
    let name = String(h ?? '').replace(/^\uFEFF/, '').trim() || `Cột ${i + 1}`;
    const n = seen.get(name) || 0;
    seen.set(name, n + 1);
    if (n > 0) name = `${name} (${n + 1})`;
    return name;
  });
  const rows = grid
    .slice(headerIdx + 1)
    .filter((r) => r.some((c) => String(c ?? '').trim() !== ''))
    .map((r) => {
      const row: Record<string, string> = {};
      headers.forEach((h, i) => {
        row[h] = String(r[i] ?? '').trim();
      });
      return row;
    });
  return { headers, rows };
}

function readCsv(file: File): Promise<string[][]> {
  return new Promise((resolve, reject) => {
    Papa.parse<string[]>(file, {
      header: false,
      skipEmptyLines: 'greedy',
      complete: (res) => resolve(res.data),
      error: reject,
    });
  });
}

/** Đọc file Excel, trả về từng trang tính dưới dạng mảng 2 chiều. */
async function readExcel(file: File): Promise<{ name: string; grid: string[][] }[]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  return wb.SheetNames.map((name) => ({
    name,
    grid: XLSX.utils.sheet_to_json<string[]>(wb.Sheets[name], {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false,
    }),
  }));
}

function downloadTemplate() {
  // BOM để Excel mở đúng tiếng Việt
  const blob = new Blob(['﻿' + CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'mau-danh-ba-khach-hang.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export function ImportLeadsModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  /** Gọi sau khi import xong, kèm danh sách email hợp lệ trong file (cả email đã có sẵn). */
  onImported: (emails: string[]) => void;
}) {
  const [stage, setStage] = useState<Stage>('pick');
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, ImportField | null>>({});
  const [sheets, setSheets] = useState<{ name: string; grid: string[][] }[]>([]);
  const [sheetName, setSheetName] = useState('');
  const [defaultRole, setDefaultRole] = useState<LeadRoleType>('buyer');
  const [mode, setMode] = useState<'skip' | 'update'>('skip');
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadTable = (grid: string[][], name: string): boolean => {
    const table = toTable(grid);
    if (table.headers.length === 0 || table.rows.length === 0) {
      setError('File không có dữ liệu. Cần một dòng tên cột và ít nhất một dòng khách hàng.');
      return false;
    }
    if (table.rows.length > MAX_ROWS) {
      setError(
        `File có ${table.rows.length.toLocaleString('vi-VN')} dòng, vượt quá giới hạn ${MAX_ROWS.toLocaleString('vi-VN')} dòng mỗi lần. Hãy chia nhỏ file.`
      );
      return false;
    }
    const m = mapHeaders(table.headers);
    setError(
      Object.values(m).includes('email')
        ? null
        : 'Không tìm thấy cột email trong file. Chọn cột chứa email ở phần ghép cột bên dưới.'
    );
    setFileName(name);
    setHeaders(table.headers);
    setMapping(m);
    setRawRows(table.rows);
    setStage('preview');
    return true;
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const isCsv = /\.csv$/i.test(file.name);
    const isExcel = /\.(xlsx|xls)$/i.test(file.name);
    if (!isCsv && !isExcel) {
      setError('Chỉ nhận file .csv, .xlsx hoặc .xls.');
      return;
    }
    try {
      if (isCsv) {
        setSheets([]);
        setSheetName('');
        loadTable(await readCsv(file), file.name);
        return;
      }
      const list = await readExcel(file);
      // Ưu tiên trang tính đầu tiên có cột email
      const first =
        list.find((sh) => sh.grid.some((r, i) => i < 10 && r.some((c) => /mail/i.test(String(c))))) ||
        list[0];
      if (!first) {
        setError('File Excel không có trang tính nào.');
        return;
      }
      setSheets(list);
      setSheetName(first.name);
      loadTable(first.grid, file.name);
    } catch {
      setError('Không đọc được file. Kiểm tra lại file hoặc lưu lại dưới dạng .xlsx rồi thử lại.');
    }
  };

  const changeSheet = (name: string) => {
    const sh = sheets.find((x) => x.name === name);
    if (!sh) return;
    setSheetName(name);
    loadTable(sh.grid, fileName);
  };

  const rows: ParsedRow[] = useMemo(() => {
    const seen = new Set<string>();
    return rawRows.map((raw) => {
      const picked: Partial<Record<ImportField, string>> = {};
      for (const h of headers) {
        const field = mapping[h];
        if (field && raw[h] != null) picked[field] = String(raw[h]);
      }
      const mapped = resolveImportRow(picked);
      const lead = buildLead(mapped, defaultRole);
      let problem: ParsedRow['problem'] = null;
      if (!isValidEmail(lead.email)) problem = 'invalid_email';
      else if (seen.has(lead.email)) problem = 'duplicate';
      else seen.add(lead.email);
      return { raw: mapped, lead, problem };
    });
  }, [rawRows, headers, mapping, defaultRole]);

  const validRows = rows.filter((r) => !r.problem);
  const validCount = validRows.length;
  const invalidCount = rows.filter((r) => r.problem === 'invalid_email').length;
  const duplicateCount = rows.filter((r) => r.problem === 'duplicate').length;
  const hasEmailColumn = Object.values(mapping).some((f) => f === 'email' || f === 'email_alt');

  const setColumn = (header: string, field: string) => {
    setError(null);
    setMapping((prev) => {
      const next = { ...prev };
      // mỗi trường chỉ gắn với một cột
      if (field) {
        for (const h of Object.keys(next)) if (next[h] === field) next[h] = null;
      }
      next[header] = (field || null) as ImportField | null;
      return next;
    });
  };

  const runImport = async () => {
    setStage('importing');
    setProgress(0);
    const total: Result = { inserted: 0, updated: 0, skipped: 0, failed: 0 };
    for (let i = 0; i < validCount; i += CHUNK_SIZE) {
      const chunk = validRows.slice(i, i + CHUNK_SIZE).map((r) => r.raw);
      try {
        const res = await fetch('/api/leads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ leads: chunk, mode, default_role: defaultRole }),
        });
        const data = await res.json();
        if (!res.ok) {
          total.failed += chunk.length;
          setError(data.error || 'Có lỗi khi lưu một phần dữ liệu');
        } else {
          total.inserted += data.inserted || 0;
          total.updated += data.updated || 0;
          total.skipped += data.skipped || 0;
          total.failed += (data.invalid || 0) + (data.duplicated || 0);
        }
      } catch {
        total.failed += chunk.length;
        setError('Mất kết nối tới máy chủ trong lúc import');
      }
      setProgress(Math.min(validCount, i + chunk.length));
    }
    setResult(total);
    setStage('done');
    onImported(validRows.map((r) => r.lead.email));
  };

  const previewRows = rows.slice(0, 8);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">Import khách hàng từ file CSV hoặc Excel</h2>
          <button
            onClick={onClose}
            disabled={stage === 'importing'}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-40"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {error}
            </div>
          )}

          {stage === 'pick' && (
            <>
              <div
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleFile(e.dataTransfer.files?.[0]);
                }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                  dragOver ? 'border-blue-500 bg-blue-50' : 'border-slate-300 bg-slate-50 hover:bg-slate-100'
                }`}
              >
                <Upload className="h-7 w-7 text-slate-400" />
                <div className="text-sm font-semibold text-slate-700">
                  Kéo thả file CSV hoặc Excel vào đây, hoặc bấm để chọn file
                </div>
                <div className="text-xs text-slate-500">
                  Nhận .csv, .xlsx, .xls. Tối đa {MAX_ROWS.toLocaleString('vi-VN')} dòng mỗi lần
                </div>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  className="hidden"
                  onChange={(e) => {
                    handleFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>

              <div className="rounded-xl border border-slate-200 p-4 text-xs text-slate-600">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="font-semibold text-slate-800">Các cột hệ thống nhận ra</span>
                  <button
                    type="button"
                    onClick={downloadTemplate}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tải file mẫu
                  </button>
                </div>
                <p>
                  Bắt buộc có cột <b>email</b>. Các cột khác không bắt buộc: ten, ho, cong_ty, vai_tro (buyer / supplier),
                  quoc_gia (VN, US...), ma_hs, nganh_hang, ghi_chu. Tên cột viết tiếng Việt có dấu hoặc tiếng Anh
                  (first_name, company_name, hs_code...) đều được.
                </p>
                <p className="mt-2">
                  File có hai cột email (ví dụ Email người liên hệ và Email công ty): hệ thống dùng email người liên
                  hệ, ô nào trống thì lấy email công ty. Cột Tên người liên hệ được tự tách thành Tên và Họ, Chức vụ
                  được ghi vào Ghi chú. Tên nước ghi bằng tiếng Việt (Hoa Kỳ, Hà Lan, Vương quốc Anh...) tự đổi sang
                  mã nước.
                </p>
                <p className="mt-2">
                  Danh sách trên Google Sheets: mở file, chọn <b>Tệp &gt; Tải xuống &gt; Microsoft Excel (.xlsx)</b>{' '}
                  rồi tải file đó lên đây.
                </p>
              </div>
            </>
          )}

          {stage === 'preview' && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                <span className="font-semibold text-slate-900">{fileName}</span>
                {sheets.length > 1 && (
                  <select
                    value={sheetName}
                    onChange={(e) => changeSheet(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
                    aria-label="Chọn trang tính"
                  >
                    {sheets.map((sh) => (
                      <option key={sh.name} value={sh.name}>
                        Trang tính: {sh.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setStage('pick');
                    setError(null);
                  }}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Chọn file khác
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ['Tổng số dòng', rows.length, 'text-slate-900'],
                  ['Sẵn sàng import', validCount, 'text-emerald-600'],
                  ['Email sai', invalidCount, invalidCount ? 'text-rose-600' : 'text-slate-400'],
                  ['Trùng trong file', duplicateCount, duplicateCount ? 'text-amber-600' : 'text-slate-400'],
                ].map(([label, value, color]) => (
                  <div key={label as string} className="rounded-xl border border-slate-200 p-3">
                    <div className="text-xs text-slate-500">{label}</div>
                    <div className={`mt-0.5 text-lg font-bold ${color}`}>{(value as number).toLocaleString('vi-VN')}</div>
                  </div>
                ))}
              </div>

              <div>
                <div className="mb-1.5 text-xs font-semibold text-slate-700">Ghép cột trong file với trường dữ liệu</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {headers.map((h) => (
                    <div key={h} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-800" title={h}>
                        {h}
                      </span>
                      <span className="text-xs text-slate-400">&rarr;</span>
                      <select
                        value={mapping[h] || ''}
                        onChange={(e) => setColumn(h, e.target.value)}
                        className={`rounded-lg border px-2 py-1 text-xs focus:border-blue-500 focus:outline-none ${
                          mapping[h] ? 'border-slate-200 text-slate-800' : 'border-dashed border-slate-300 text-slate-400'
                        }`}
                      >
                        <option value="">Bỏ qua</option>
                        {IMPORT_FIELDS.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs font-semibold text-slate-700">Vai trò cho dòng không ghi vai trò</div>
                  <div className="mt-2 flex gap-2">
                    {(
                      [
                        ['buyer', 'Buyer Quốc tế'],
                        ['supplier', 'Supplier Việt Nam'],
                      ] as [LeadRoleType, string][]
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setDefaultRole(val)}
                        className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-semibold ${
                          defaultRole === val ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs font-semibold text-slate-700">Khi email đã có trong danh bạ</div>
                  <div className="mt-2 space-y-1.5 text-xs text-slate-700">
                    <label className="flex items-center gap-2">
                      <input type="radio" checked={mode === 'skip'} onChange={() => setMode('skip')} />
                      Bỏ qua, giữ nguyên dữ liệu cũ
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="radio" checked={mode === 'update'} onChange={() => setMode('update')} />
                      Cập nhật theo file (ô trống giữ nguyên)
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-semibold text-slate-700">
                  Xem trước {previewRows.length} dòng đầu
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Email</th>
                        <th className="px-3 py-2">Họ tên</th>
                        <th className="px-3 py-2">Công ty</th>
                        <th className="px-3 py-2">Vai trò</th>
                        <th className="px-3 py-2">Quốc gia</th>
                        <th className="px-3 py-2">Mã HS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewRows.map((r, i) => (
                        <tr key={i} className={r.problem ? 'bg-rose-50/60' : ''}>
                          <td className="px-3 py-2 font-medium text-slate-800">
                            {r.lead.email || <span className="text-slate-400">(trống)</span>}
                            {r.problem && (
                              <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                                {r.problem === 'invalid_email' ? 'Email sai' : 'Trùng'}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {[r.lead.first_name, r.lead.last_name].filter(Boolean).join(' ')}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{r.lead.company_name}</td>
                          <td className="px-3 py-2 text-slate-600">{r.lead.role_type === 'buyer' ? 'Buyer' : 'Supplier'}</td>
                          <td className="px-3 py-2 text-slate-600">{r.lead.country}</td>
                          <td className="px-3 py-2 font-mono text-slate-600">{r.lead.hs_code}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {stage === 'importing' && (
            <div className="py-8 text-center">
              <Loader2 className="mx-auto h-7 w-7 animate-spin text-blue-600" />
              <div className="mt-3 text-sm font-semibold text-slate-800">
                Đang lưu {progress.toLocaleString('vi-VN')} / {validCount.toLocaleString('vi-VN')} khách hàng
              </div>
              <div className="mx-auto mt-3 h-2 w-full max-w-sm overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all"
                  style={{ width: `${validCount ? (progress / validCount) * 100 : 0}%` }}
                />
              </div>
              <div className="mt-2 text-xs text-slate-500">Không đóng cửa sổ trong lúc đang import.</div>
            </div>
          )}

          {stage === 'done' && result && (
            <div className="py-4">
              <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                Đã import xong
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ['Thêm mới', result.inserted, 'text-emerald-600'],
                  ['Cập nhật', result.updated, 'text-blue-600'],
                  ['Bỏ qua (đã có)', result.skipped, 'text-slate-700'],
                  ['Không lưu được', result.failed + invalidCount + duplicateCount, 'text-rose-600'],
                ].map(([label, value, color]) => (
                  <div key={label as string} className="rounded-xl border border-slate-200 p-3">
                    <div className="text-xs text-slate-500">{label}</div>
                    <div className={`mt-0.5 text-lg font-bold ${color}`}>{(value as number).toLocaleString('vi-VN')}</div>
                  </div>
                ))}
              </div>
              {invalidCount + duplicateCount > 0 && (
                <p className="mt-3 text-xs text-slate-500">
                  Mục &quot;Không lưu được&quot; gồm các dòng có email sai hoặc trùng lặp trong file.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
          {stage === 'done' ? (
            <button onClick={onClose} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              Đóng
            </button>
          ) : (
            <>
              <button
                onClick={onClose}
                disabled={stage === 'importing'}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 disabled:opacity-40"
              >
                Hủy
              </button>
              {stage === 'preview' && (
                <button
                  onClick={runImport}
                  disabled={!hasEmailColumn || validCount === 0}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  Import {validCount.toLocaleString('vi-VN')} khách hàng
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
