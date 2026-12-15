import type { Metadata } from 'next';
import { PublishDialog } from '@/components/video/PublishDialog';
import { VideoBoard } from '@/components/video/VideoBoard';
import { requireMember } from '@/lib/guard';
import { getVideos } from '@/lib/queries';

export const metadata: Metadata = { title: 'Видео' };

export default async function VideoPage() {
  const me = await requireMember('/video');
  const videos = await getVideos(me);
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="h-page">Видео</h1>
        {me.canPublishVideo && <PublishDialog />}
      </div>
      <VideoBoard videos={videos} />
    </div>
  );
}
