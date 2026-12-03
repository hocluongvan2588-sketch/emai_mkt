import { UnsubscribeView } from './UnsubscribeView';

// Trang mở từ link trong email, luôn dựng theo từng yêu cầu
export const instant = false;

export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <UnsubscribeView token={decodeURIComponent(token)} />;
}
