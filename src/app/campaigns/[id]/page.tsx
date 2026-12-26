'use client';

import { useParams } from 'next/navigation';
import { CampaignDetailView } from '@/components/campaigns/CampaignDetailView';

export default function CampaignDetailPage() {
  const params = useParams<{ id: string }>();
  return <CampaignDetailView campaignId={params.id} />;
}
