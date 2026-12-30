'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import CodeIntro from '@/components/code/CodeIntro';
import { markIntroSeen } from '@/components/code/CodeSection';

// Kod bo'limi nimalar qila oladi — «Nimalar qila oladi» bosilganda ochiladi (hamma ko'ra oladi).
export default function IntroPage() {
  const router = useRouter();
  const [allowed, setAllowed] = useState(null);
  useEffect(() => {
    fetch('/api/code')
      .then((r) => r.json())
      .then((j) => setAllowed(Boolean(j.allowed)))
      .catch(() => setAllowed(false));
  }, []);
  function done() {
    if (allowed) markIntroSeen();
    router.push('/code');
  }
  return <CodeIntro onDone={done} doneLabel={allowed === false ? 'Proga obuna boʻlish' : 'Boshlash'} skipLabel="Yopish" />;
}
