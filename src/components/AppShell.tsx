'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Inbox,
  Send,
  Users,
  MailCheck,
  Sparkles,
  Menu,
  X,
  LogOut,
  ShieldCheck,
  UserCog,
  NotebookText,
  UsersRound,
  KeyRound,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SessionUser } from '@/lib/session-token';

const NAV_ITEMS = [
  { href: '/', label: 'Tổng quan', icon: LayoutDashboard, adminOnly: false },
  { href: '/inbox', label: 'Hộp thư tập trung', icon: Inbox, adminOnly: false },
  { href: '/campaigns', label: 'Chiến dịch', icon: Send, adminOnly: false },
  { href: '/leads', label: 'Danh bạ khách hàng', icon: Users, adminOnly: false },
  { href: '/accounts', label: 'Hộp thư gửi', icon: MailCheck, adminOnly: true },
  { href: '/users', label: 'Người dùng', icon: UsersRound, adminOnly: true },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checkedAuth, setCheckedAuth] = useState(false);

  // Trang đăng nhập và trang hủy nhận email (/u/...) mở được khi chưa đăng nhập
  const isLoginPage = pathname === '/login' || pathname.startsWith('/u/');
  const isGuidePage = pathname.startsWith('/huong-dan');

  useEffect(() => {
    if (isLoginPage) {
      setCheckedAuth(true);
      return;
    }
    let mounted = true;
    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : { user: null }))
      .then((data) => {
        if (!mounted) return;
        if (!data.user) {
          router.replace('/login');
        } else {
          setUser(data.user);
        }
        setCheckedAuth(true);
      })
      .catch(() => {
        if (mounted) setCheckedAuth(true);
      });
    return () => {
      mounted = false;
    };
  }, [isLoginPage, pathname, router]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    router.replace('/login');
  };

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (!checkedAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.adminOnly || user?.role === 'admin'
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Mobile Header */}
      <div className="fixed top-0 left-0 right-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="font-bold tracking-tight text-slate-900">Vexim Mail</span>
        </div>
        <div className="flex items-center gap-1">
          <Link
            href="/huong-dan"
            onClick={() => setMobileOpen(false)}
            className={`rounded-lg p-2 hover:bg-slate-100 ${
              isGuidePage ? 'text-blue-600' : 'text-slate-600'
            }`}
            aria-label="Hướng dẫn sử dụng"
            title="Hướng dẫn sử dụng"
          >
            <NotebookText className="h-5 w-5" />
          </Link>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Mở menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center gap-3 border-b border-slate-100 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900">
              Vexim Mail Engine
            </div>
            <div className="text-xs text-slate-500">B2B Outreach &amp; Sàn B2B</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 ${
                      isActive ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4">
          {user && (
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-slate-900">
                    {user.full_name}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">{user.email}</div>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    user.role === 'admin'
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {user.role === 'admin' ? (
                    <>
                      <ShieldCheck className="h-3 w-3" /> Admin
                    </>
                  ) : (
                    <>
                      <UserCog className="h-3 w-3" /> Vận hành
                    </>
                  )}
                </span>
              </div>
              <Link
                href="/doi-mat-khau"
                onClick={() => setMobileOpen(false)}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Đổi mật khẩu
              </Link>
              <button
                onClick={handleLogout}
                className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Đăng xuất
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="min-w-0 flex-1 pt-14 lg:pt-0">
        {/* Desktop Header */}
        <header className="sticky top-0 z-20 hidden h-16 items-center justify-end gap-3 border-b border-slate-200 bg-white/90 px-8 backdrop-blur lg:flex">
          <Link
            href="/huong-dan"
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors ${
              isGuidePage
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <NotebookText className={`h-4 w-4 ${isGuidePage ? 'text-blue-600' : 'text-slate-500'}`} />
            Hướng dẫn sử dụng
          </Link>
        </header>
        <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}
