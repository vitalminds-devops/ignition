import { redirect } from 'next/navigation';

export default async function Page({
  params,
}: {
  params: Promise<{ partId: string }>;
}) {
  const { partId } = await params;
  redirect('/spare-parts/' + encodeURIComponent(partId));
}
