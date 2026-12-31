import VoiceWorker from '@/components/code/VoiceWorker';

// v3.4.0: ovozli yordamchining ishchi oynasi (kompyuter ilovasida, odatda yashirin):
// ovoz bilan aytilgan katta ishni Kod bo'limining o'sha agenti shu yerda bajaradi.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ovozli yordamchi' };

export default function Page() {
  return <VoiceWorker />;
}
