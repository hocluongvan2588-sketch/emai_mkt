'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Bold, Italic, List, ListOrdered, Undo2, Redo2 } from 'lucide-react';
import { htmlToPlainText, textToHtml } from '@/lib/email-html';

export interface RichEmailEditorHandle {
  insertToken: (token: string) => void;
  focus: () => void;
}

interface RichEmailEditorProps {
  /** Thay đổi khi chuyển giữa các thư hoặc đổi mẫu, để reset editor & undo stack gọn gàng */
  stepKey: string;
  value: string;
  placeholder?: string;
  onChange: (next: string) => void;
}

interface HistorySnapshot {
  html: string;
  start: number;
  end: number;
}

const RICH_HTML_TAG_RE = /<\/?(?:p|div|br|strong|b|em|i|ul|ol|li)\b[^>]*>/i;

function toEditorHtml(value: string): string {
  if (!value || !value.trim()) return '';
  if (RICH_HTML_TAG_RE.test(value)) {
    return cleanEditorHtml(value);
  }
  const html = textToHtml(value);
  // Bỏ inline style dài trong editor DOM để trình duyệt chỉnh sửa mượt hơn
  return html.replace(/<(p|ul|ol|li)\s+style="[^"]*">/gi, '<$1>');
}

function cleanEditorHtml(rawHtml: string): string {
  let html = rawHtml
    .replace(/\r\n/g, '\n')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<b\b[^>]*>/gi, '<strong>')
    .replace(/<\/b>/gi, '</strong>')
    .replace(/<i\b[^>]*>/gi, '<em>')
    .replace(/<\/i>/gi, '</em>')
    .replace(/<div\b[^>]*>/gi, '<p>')
    .replace(/<\/div>/gi, '</p>');

  html = html.replace(/<\/?([a-z0-9-]+)\b[^>]*>/gi, (full, tag: string) => {
    const t = tag.toLowerCase();
    if (!['p', 'br', 'strong', 'em', 'ul', 'ol', 'li'].includes(t)) return '';
    if (t === 'br') return '<br>';
    return full.startsWith('</') ? `</${t}>` : `<${t}>`;
  });

  // Nếu không còn chữ (chỉ có thẻ trống / <br> / &nbsp;), trả về chuỗi rỗng
  if (!htmlToPlainText(html).trim()) return '';
  return html;
}

function getSelectionOffsets(root: HTMLElement): { start: number; end: number } {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return { start: 0, end: 0 };
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return { start: 0, end: 0 };
  }
  const preStart = range.cloneRange();
  preStart.selectNodeContents(root);
  preStart.setEnd(range.startContainer, range.startOffset);
  const start = preStart.toString().length;

  const preEnd = range.cloneRange();
  preEnd.selectNodeContents(root);
  preEnd.setEnd(range.endContainer, range.endOffset);
  const end = preEnd.toString().length;

  return { start, end };
}

function setSelectionOffsets(root: HTMLElement, start: number, end: number) {
  const sel = window.getSelection();
  if (!sel) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  let charCount = 0;
  let startNode: Node | null = null;
  let startOff = 0;
  let endNode: Node | null = null;
  let endOff = 0;

  while (node) {
    const len = node.textContent?.length ?? 0;
    const nextCount = charCount + len;
    if (!startNode && start <= nextCount) {
      startNode = node;
      startOff = Math.max(0, start - charCount);
    }
    if (!endNode && end <= nextCount) {
      endNode = node;
      endOff = Math.max(0, end - charCount);
      break;
    }
    charCount = nextCount;
    node = walker.nextNode();
  }

  const range = document.createRange();
  if (startNode && endNode) {
    range.setStart(startNode, startOff);
    range.setEnd(endNode, endOff);
  } else {
    range.selectNodeContents(root);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

export const RichEmailEditor = forwardRef<RichEmailEditorHandle, RichEmailEditorProps>(
  function RichEmailEditor({ stepKey, value, placeholder, onChange }, ref) {
    const editorRef = useRef<HTMLDivElement | null>(null);
    const savedRangeRef = useRef<Range | null>(null);
    const lastEmittedRef = useRef<string>(value);
    const historyRef = useRef<{
      stack: HistorySnapshot[];
      index: number;
      lastStreakAt: number;
      lastStreakType: string | null;
    }>({
      stack: [{ html: toEditorHtml(value), start: 0, end: 0 }],
      index: 0,
      lastStreakAt: 0,
      lastStreakType: null,
    });

    const [activeFormats, setActiveFormats] = useState({
      bold: false,
      italic: false,
      bullet: false,
      numbered: false,
    });
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);
    const [isEmpty, setIsEmpty] = useState(() => !htmlToPlainText(value).trim());

    const syncHistoryFlags = useCallback(() => {
      const h = historyRef.current;
      setCanUndo(h.index > 0);
      setCanRedo(h.index < h.stack.length - 1);
    }, []);

    const refreshFormatState = useCallback(() => {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
        return;
      }
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
      try {
        setActiveFormats({
          bold: document.queryCommandState('bold'),
          italic: document.queryCommandState('italic'),
          bullet: document.queryCommandState('insertUnorderedList'),
          numbered: document.queryCommandState('insertOrderedList'),
        });
      } catch {
        // Bỏ qua nếu trình duyệt không hỗ trợ queryCommandState ở ngữ cảnh hiện tại
      }
    }, []);

    const lastStepKeyRef = useRef<string>(stepKey);
    const didInitRef = useRef(false);

    // Đặt thẻ xuống dòng mặc định là <p>
    useEffect(() => {
      try {
        document.execCommand('defaultParagraphSeparator', false, 'p');
      } catch {
        // Không bắt buộc
      }
    }, []);

    // Chỉ nạp lại DOM & reset lịch sử undo khi lần đầu mount, đổi tab (stepKey), hoặc thay đổi từ bên ngoài
    useEffect(() => {
      const el = editorRef.current;
      if (!el) return;
      const stepChanged = stepKey !== lastStepKeyRef.current;
      const externalValueChanged = value !== lastEmittedRef.current;
      if (didInitRef.current && !stepChanged && !externalValueChanged) return;

      didInitRef.current = true;
      lastStepKeyRef.current = stepKey;
      const nextHtml = toEditorHtml(value);
      el.innerHTML = nextHtml;
      lastEmittedRef.current = value;
      savedRangeRef.current = null;
      historyRef.current = {
        stack: [{ html: nextHtml, start: 0, end: 0 }],
        index: 0,
        lastStreakAt: 0,
        lastStreakType: null,
      };
      setIsEmpty(!htmlToPlainText(nextHtml).trim());
      syncHistoryFlags();
    }, [stepKey, value, syncHistoryFlags]);

    useEffect(() => {
      const onSelectionChange = () => refreshFormatState();
      document.addEventListener('selectionchange', onSelectionChange);
      return () => document.removeEventListener('selectionchange', onSelectionChange);
    }, [refreshFormatState]);

    const pushSnapshot = useCallback(
      (coalesceType: string | null) => {
        const el = editorRef.current;
        if (!el) return;
        const html = el.innerHTML;
        const { start, end } = getSelectionOffsets(el);
        const h = historyRef.current;
        const now = Date.now();
        const cur = h.stack[h.index];

        if (cur && cur.html === html) return;

        if (
          coalesceType &&
          h.lastStreakType === coalesceType &&
          now - h.lastStreakAt < 450 &&
          h.index > 0 &&
          h.index === h.stack.length - 1
        ) {
          h.stack[h.index] = { html, start, end };
        } else {
          h.stack = h.stack.slice(0, h.index + 1);
          h.stack.push({ html, start, end });
          if (h.stack.length > 100) h.stack.shift();
          h.index = h.stack.length - 1;
        }
        h.lastStreakAt = now;
        h.lastStreakType = coalesceType;
        syncHistoryFlags();
      },
      [syncHistoryFlags]
    );

    const emitChange = useCallback(() => {
      const el = editorRef.current;
      if (!el) return;
      const cleaned = cleanEditorHtml(el.innerHTML);
      lastEmittedRef.current = cleaned;
      setIsEmpty(!cleaned);
      onChange(cleaned);
    }, [onChange]);

    const restoreSelectionOrEnd = useCallback(() => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      const sel = window.getSelection();
      if (!sel) return;
      if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
        sel.removeAllRanges();
        sel.addRange(savedRangeRef.current);
      } else if (!sel.rangeCount || !el.contains(sel.anchorNode)) {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }, []);

    const execFormat = useCallback(
      (cmd: 'bold' | 'italic' | 'insertUnorderedList' | 'insertOrderedList') => {
        restoreSelectionOrEnd();
        document.execCommand(cmd, false);
        pushSnapshot(null);
        emitChange();
        refreshFormatState();
      },
      [restoreSelectionOrEnd, pushSnapshot, emitChange, refreshFormatState]
    );

    const insertPlainTextAtCursor = useCallback(
      (text: string) => {
        restoreSelectionOrEnd();
        const ok = document.execCommand('insertText', false, text);
        if (!ok) {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            range.deleteContents();
            const textNode = document.createTextNode(text);
            range.insertNode(textNode);
            range.setStartAfter(textNode);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
        pushSnapshot(null);
        emitChange();
        refreshFormatState();
      },
      [restoreSelectionOrEnd, pushSnapshot, emitChange, refreshFormatState]
    );

    const undo = useCallback(() => {
      const el = editorRef.current;
      const h = historyRef.current;
      if (!el || h.index <= 0) return;
      h.index -= 1;
      h.lastStreakType = null;
      const snap = h.stack[h.index];
      el.innerHTML = snap.html;
      el.focus();
      setSelectionOffsets(el, snap.start, snap.end);
      emitChange();
      syncHistoryFlags();
      refreshFormatState();
    }, [emitChange, syncHistoryFlags, refreshFormatState]);

    const redo = useCallback(() => {
      const el = editorRef.current;
      const h = historyRef.current;
      if (!el || h.index >= h.stack.length - 1) return;
      h.index += 1;
      h.lastStreakType = null;
      const snap = h.stack[h.index];
      el.innerHTML = snap.html;
      el.focus();
      setSelectionOffsets(el, snap.start, snap.end);
      emitChange();
      syncHistoryFlags();
      refreshFormatState();
    }, [emitChange, syncHistoryFlags, refreshFormatState]);

    useImperativeHandle(
      ref,
      () => ({
        insertToken: (token: string) => insertPlainTextAtCursor(token),
        focus: () => editorRef.current?.focus(),
      }),
      [insertPlainTextAtCursor]
    );

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;
      const key = e.key.toLowerCase();

      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (key === 'b') {
        e.preventDefault();
        execFormat('bold');
        return;
      }
      if (key === 'i') {
        e.preventDefault();
        execFormat('italic');
      }
    };

    const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
      const native = e.nativeEvent as InputEvent;
      const inputType = native?.inputType || 'insertText';
      const coalesce =
        inputType === 'insertText'
          ? 'insertText'
          : inputType === 'deleteContentBackward'
            ? 'deleteBack'
            : null;
      pushSnapshot(coalesce);
      emitChange();
      refreshFormatState();
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const plain = e.clipboardData.getData('text/plain');
      if (!plain) return;
      insertPlainTextAtCursor(plain);
    };

    const btnClass = (active: boolean) =>
      `inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition ${
        active
          ? 'bg-blue-100 font-semibold text-blue-700'
          : 'text-slate-700 hover:bg-white'
      }`;

    return (
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('bold')}
              className={btnClass(activeFormats.bold)}
              title="In đậm (Ctrl+B)"
            >
              <Bold className="h-3.5 w-3.5" /> Đậm
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('italic')}
              className={btnClass(activeFormats.italic)}
              title="In nghiêng (Ctrl+I)"
            >
              <Italic className="h-3.5 w-3.5" /> Nghiêng
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('insertUnorderedList')}
              className={btnClass(activeFormats.bullet)}
              title="Danh sách gạch đầu dòng"
            >
              <List className="h-3.5 w-3.5" /> Gạch đầu dòng
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('insertOrderedList')}
              className={btnClass(activeFormats.numbered)}
              title="Danh sách đánh số"
            >
              <ListOrdered className="h-3.5 w-3.5" /> Đánh số
            </button>
          </div>
          <div className="flex items-center gap-0.5 border-l border-slate-200 pl-1.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={undo}
              disabled={!canUndo}
              className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-slate-600 hover:bg-white disabled:opacity-35"
              title="Hoàn tác (Ctrl+Z)"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={redo}
              disabled={!canRedo}
              className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-slate-600 hover:bg-white disabled:opacity-35"
              title="Làm lại (Ctrl+Y)"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="relative">
          {isEmpty && placeholder && (
            <div className="pointer-events-none absolute top-3 left-3 right-3 text-sm text-slate-400">
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            onInput={handleInput}
            onKeyDown={handleKeyDown}
            onKeyUp={refreshFormatState}
            onMouseUp={refreshFormatState}
            onPaste={handlePaste}
            className="min-h-[220px] max-h-[400px] w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-800 focus:border-blue-500 focus:outline-none [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-3 [&_p:last-child]:mb-0 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
          />
        </div>
      </div>
    );
  }
);
