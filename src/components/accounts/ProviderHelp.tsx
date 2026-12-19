import { ExternalLink } from 'lucide-react';
import type { EmailProvider } from '@/lib/types';

interface Help {
  steps: React.ReactNode[];
  links: { label: string; href: string }[];
  warning?: string;
}

const HELP: Record<EmailProvider, Help> = {
  google: {
    steps: [
      'Bật xác minh 2 bước cho tài khoản Google của hộp thư.',
      <>
        Tạo <b>App Password</b> (mật khẩu ứng dụng 16 ký tự) và dán vào ô mật khẩu bên dưới. Không dùng mật khẩu
        đăng nhập thường.
      </>,
      'Với Google Workspace: nếu không thấy mục App Password, Admin của Workspace cần cho phép trong trang quản trị.',
    ],
    links: [
      { label: 'Bật xác minh 2 bước', href: 'https://support.google.com/accounts/answer/185839' },
      { label: 'Tạo App Password', href: 'https://support.google.com/accounts/answer/185833' },
    ],
  },
  microsoft: {
    steps: [
      <>
        Admin Microsoft 365 cần bật <b>Authenticated SMTP</b> (SMTP AUTH) cho hộp thư này. Tính năng này thường bị
        tắt sẵn.
      </>,
      'Nếu tài khoản có xác minh nhiều bước, tạo App Password và dán vào ô mật khẩu bên dưới.',
    ],
    links: [
      {
        label: 'Bật SMTP AUTH cho hộp thư',
        href: 'https://learn.microsoft.com/en-us/exchange/clients-and-mobile-in-exchange-online/authenticated-client-smtp-submission',
      },
    ],
  },
  resend_ses: {
    steps: [
      'Xác minh tên miền gửi trong trang quản trị Resend (thêm các bản ghi DNS Resend cung cấp).',
      <>
        Tạo API key và dán vào ô <b>API key</b> bên dưới. Hệ thống tự dùng tên đăng nhập &quot;resend&quot;.
      </>,
    ],
    links: [{ label: 'Gửi email qua SMTP của Resend', href: 'https://resend.com/docs/send-with-smtp' }],
    warning:
      'Chỉ dùng cho thư giao dịch (link mời Sàn B2B, thông báo RFQ). Resend không cho gửi email chào hàng tới người chưa đồng ý nhận, và không nhận được thư trả lời.',
  },
  smtp_custom: {
    steps: [
      'Lấy địa chỉ máy chủ gửi (SMTP), máy chủ nhận (IMAP) và cổng trong email bàn giao hoặc trang quản trị của nhà cung cấp email (Tenten, Mắt Bão, PA Việt Nam, Zoho...).',
      'Nhập mật khẩu của hộp thư, rồi bấm Kiểm tra kết nối trước khi lưu.',
      <>
        Riêng <b>Zoho</b>: gói miễn phí (Forever Free) không hỗ trợ IMAP — gửi thư vẫn được nhưng không nhận
        được thư trả lời. Cần nâng cấp lên Zoho Mail Lite (~$1/user/tháng) rồi bật IMAP Access trong Zoho
        (Settings → Mail Accounts → IMAP Access). Nếu bật xác minh 2 bước, dùng Application-Specific Password.
      </>,
    ],
    links: [
      { label: 'Hướng dẫn IMAP của Zoho', href: 'https://www.zoho.com/mail/help/imap-access.html' },
    ],
  },
};

export function ProviderHelp({ provider }: { provider: EmailProvider }) {
  const help = HELP[provider];
  return (
    <div className="mt-2.5 rounded-xl border border-blue-100 bg-blue-50/60 p-3 text-xs text-slate-700">
      <ol className="list-decimal space-y-1 pl-4">
        {help.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      {help.links.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {help.links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
            >
              {l.label}
              <ExternalLink className="h-3 w-3" />
            </a>
          ))}
        </div>
      )}
      {help.warning && (
        <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-800">{help.warning}</p>
      )}
    </div>
  );
}
