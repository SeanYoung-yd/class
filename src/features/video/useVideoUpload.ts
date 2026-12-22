import { useEffect, useRef, useState } from 'react';
import { uploadVideoFile, type VideoUploadStatus } from './uploadVideo';

type Upload = { controller: AbortController; saving: boolean };

export function useVideoUpload() {
  const active = useRef<Upload>();
  const [progress, setProgress] = useState<VideoUploadStatus>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => () => {
    const upload = active.current;
    active.current = undefined;
    if (upload && !upload.saving) upload.controller.abort();
  }, []);

  async function start(assetId: string, file: File, save: (uploaded: Awaited<ReturnType<typeof uploadVideoFile>>) => Promise<void>) {
    if (active.current) return;
    const upload = { controller: new AbortController(), saving: false };
    active.current = upload;
    setError('');
    try {
      const uploaded = await uploadVideoFile(assetId, file, setProgress, upload.controller.signal);
      upload.controller.signal.throwIfAborted();
      upload.saving = true;
      setSaving(true);
      setProgress({ text: '正在保存视频版本…', percent: 100 });
      await save(uploaded);
    } catch (error) {
      if (active.current === upload && !upload.controller.signal.aborted) {
        setError(error instanceof Error ? error.message : '视频上传失败，请重试');
      }
    } finally {
      if (active.current === upload) {
        active.current = undefined;
        setProgress(undefined);
        setSaving(false);
      }
    }
  }

  function requestClose(close: () => void) {
    const upload = active.current;
    if (upload?.saving) return;
    if (upload && !window.confirm('退出将取消本次视频上传。确定退出吗？')) return;
    if (upload) {
      active.current = undefined;
      upload.controller.abort();
      setProgress(undefined);
    }
    close();
  }

  return { start, requestClose, progress, error, saving, clearError: () => setError('') };
}
