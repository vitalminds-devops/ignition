'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';

export function OutboxDraftNotice({
  message,
  photo,
}: {
  message: string;
  photo?: File;
}) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!photo) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setUrl(reader.result);
    };
    reader.readAsDataURL(photo);
    return () => {
      reader.onload = null;
      reader.abort();
    };
  }, [photo]);
  return (
    <div className="space-y-3">
      <Alert>
        <AlertDescription>
          {message}{' '}
          <Link href="/m/outbox" className="font-medium underline">
            Open the Outbox
          </Link>
        </AlertDescription>
      </Alert>
      {photo && url && (
        <Image
          src={url}
          alt="Photo kept on this phone"
          width={320}
          height={240}
          unoptimized
          className="max-h-52 w-auto rounded-lg object-contain"
        />
      )}
    </div>
  );
}

export function SignInToSave() {
  return (
    <Alert>
      <AlertDescription>
        Your draft is still here.{' '}
        <Link
          href="/login"
          className="font-medium underline"
          target="_blank"
          rel="noreferrer"
        >
          Sign in
        </Link>{' '}
        and return here to retry.
      </AlertDescription>
    </Alert>
  );
}
