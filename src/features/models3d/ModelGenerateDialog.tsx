import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '@/api/api';
import { Field, FileDropzone, Modal } from '@/components/ui';
import { MODEL_IMAGE_LIMIT } from '@/domain/model3d';
import { newEditorId } from '@/renderers/three/editorStorage';
import { useAsyncAction } from '../common';

function readReference(file: File): Promise<string> {
  if (file.size > MODEL_IMAGE_LIMIT || !/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error('请选择 10 MB 以内的 PNG、JPEG 或 WebP 图片。');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('参考图片读取失败，请重新选择。'));
    reader.readAsDataURL(file);
  });
}

export function ModelGenerateDialog({ cid, mode, onClose }: {
  cid: string;
  mode: 'text' | 'image';
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { run, busy, error } = useAsyncAction();
  const [prompt, setPrompt] = useState('');
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const requestId = useRef(newEditorId());
  const status = useQuery({ queryKey: ['model-ai', cid], queryFn: () => api.models.status(cid) });
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function submit() {
    const id = requestId.current;
    const model = await run(async () => {
      if (mode === 'image' && file) {
        const image = await readReference(file);
        return api.models.generate(cid, { mode, prompt: prompt.trim(), image, requestId: id });
      }
      return api.models.generate(cid, { mode: 'text', prompt: prompt.trim(), requestId: id });
    }, '已生成三维教学模型');
    if (model) navigate(`/c/${cid}/content/models/${model.id}?edit=1`);
  }

  return <Modal open title={mode === 'text' ? '文生 3D' : '图生 3D'} onClose={() => { if (!busy) onClose(); }}
    footer={<button className="btn btn-primary" disabled={busy || !status.data?.generation ||
      (mode === 'text' ? !prompt.trim() : !file)} onClick={submit}>
      {busy ? '正在生成模型…' : '生成 3D 模型'}
    </button>}>
    <div className="stack">
      {status.data?.generation === false && <p className="notice warn">请启动本地平台服务并配置 AI 网关后生成模型。</p>}
      {status.isError && <button className="btn" onClick={() => status.refetch()}>重试连接 AI 服务</button>}
      {mode === 'image' && <>
        <FileDropzone accept="image/png,image/jpeg,image/webp" maxSize={MODEL_IMAGE_LIMIT}
          label="上传参考图片 A" hint={file?.name ?? '支持 PNG、JPEG、WebP，单张不超过 10 MB'}
          onFile={(selected) => { requestId.current = newEditorId(); setFile(selected); }} />
        {preview && <img src={preview} alt="参考图片 A" style={{ maxHeight: 180, objectFit: 'contain' }} />}
      </>}
      <Field label={mode === 'text' ? '课程知识点或模型描述' : '补充教学要求（选填）'}>
        <textarea className="textarea" value={prompt} maxLength={1500} disabled={busy}
          onChange={(event) => { requestId.current = newEditorId(); setPrompt(event.target.value); }}
          placeholder={mode === 'text' ? '例如，绘制凸透镜、光源和接收屏，并区分各部件' : '例如，强调图中活塞与连杆的连接'} />
      </Field>
      {busy && <p role="status" className="notice">正在构建模型部件，请保留当前页面。</p>}
      {error && <p role="alert" className="notice danger">{error}</p>}
    </div>
  </Modal>;
}
