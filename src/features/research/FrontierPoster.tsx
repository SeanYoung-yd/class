import { Modal, useToast } from '@/components/ui';
import type { FrontierPaper } from '@/domain/academicFrontier';
import { downloadBlob } from '@/lib/pdf';

export function PosterDialog({ papers, close }: { papers: FrontierPaper[]; close: () => void }) {
  const title = papers.length === 1 ? papers[0].title : '学术文献导读';
  const toast = useToast();
  function download() {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1700;
    const ctx = canvas.getContext('2d');
    if (!ctx) { toast.push('error', '浏览器无法绘制海报'); return; }
    ctx.fillStyle = '#f3f7ff';
    ctx.fillRect(0, 0, 1200, 1700);
    ctx.fillStyle = '#173d68';
    ctx.fillRect(0, 0, 1200, 300);
    ctx.fillStyle = '#fff';
    ctx.font = '700 48px sans-serif';
    drawLines(ctx, '学术前沿追踪', 75, 105, 1050, 56, 1);
    ctx.font = '38px sans-serif';
    drawLines(ctx, title, 75, 181, 1050, 47, 2);
    const height = Math.min(1160 / papers.length - 18, 430);
    let y = 365;
    for (const paper of papers) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(65, y, 1070, height);
      ctx.fillStyle = '#1d4f84';
      ctx.font = '26px sans-serif';
      drawLines(ctx, [paper.source, paper.published, paper.preset ? '预设' : ''].filter(Boolean).join(' · '), 100, y + 36, 1000, 32, 1);
      ctx.fillStyle = '#111f30';
      ctx.font = '700 34px sans-serif';
      const headline = drawLines(ctx, paper.title, 100, y + 74, 1000, 40, height < 260 ? 1 : 2);
      ctx.font = '24px sans-serif';
      drawLines(ctx, paper.authors, 100, headline, 1000, 32, 1);
      drawLines(ctx, paper.abstract ?? '请通过文献来源查看摘要和正文。', 100, headline + 39, 1000, 32, Math.max(1, Math.floor((height - 164) / 32)));
      if (paper.doi && height > 270) drawLines(ctx, 'DOI ' + paper.doi, 100, y + height - 22, 1000, 32, 1);
      y += height + 18;
    }
    ctx.fillStyle = '#254563';
    ctx.font = '24px sans-serif';
    drawLines(ctx, '学术文献资料 · 引用时请核对正式来源', 72, 1630, 1050, 32, 1);
    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, '学术海报.png');
      else toast.push('error', '海报生成失败');
    }, 'image/png');
  }

  return <Modal open wide title="学术海报预览" onClose={close} footer={<>
    <button className="btn" onClick={close}>关闭</button><button className="btn btn-primary" onClick={download}>下载 PNG</button>
  </>}>
    <div className="frontier-poster"><header><div>学术前沿追踪</div><h2>{title}</h2></header>
      {papers.map((paper) => <article key={paper.id}><small>{[paper.source, paper.published, paper.preset ? '预设' : ''].filter(Boolean).join(' · ')}</small>
        <h3>{paper.title}</h3><p>{paper.authors}</p>{paper.abstract && <p>{paper.abstract}</p>}{paper.doi && <div className="caption">DOI {paper.doi}</div>}
      </article>)}
    </div>
  </Modal>;
}

function drawLines(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, height: number, maxLines: number) {
  let line = '';
  let count = 1;
  for (const char of value) {
    if (ctx.measureText(line + char).width <= width - 20) { line += char; continue; }
    if (count === maxLines) {
      ctx.fillText(line.trimEnd() + '…', x, y);
      return y + height;
    }
    ctx.fillText(line, x, y);
    line = char.trimStart();
    y += height;
    count += 1;
  }
  if (line) ctx.fillText(line, x, y);
  return y + height;
}