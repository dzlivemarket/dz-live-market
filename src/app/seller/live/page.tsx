import { redirect } from 'next/navigation';
import SellerLiveManager from '@/components/seller-live-manager';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export default async function SellerLivePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'SELLER') redirect('/');
  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { status: true },
  });
  if (seller?.status !== 'APPROVED') redirect('/seller/apply');
  return <SellerLiveManager locale={user.preferredLocale} />;
}
