import { useEffect, useState } from 'react';
import { getMedia } from '@/lib/mediaStore';

export function useMediaUrl(source?: string) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!source?.startsWith('local-media:')) { setUrl(source); return; }
    let active = true;
    let objectUrl: string | undefined;
    setUrl(undefined);
    void getMedia(source.slice('local-media:'.length)).then((file) => {
      if (!active || !file) return;
      objectUrl = URL.createObjectURL(file);
      setUrl(objectUrl);
    });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [source]);
  return url;
}
