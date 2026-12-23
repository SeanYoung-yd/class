import { useState } from 'react';
import { Card, Field, InfoNote, Tabs } from '@/components/ui';
import { downloadBlob } from '@/lib/pdf';

const tools = [
  { key: 'analysis', label: '数据分析' },
  { key: 'image', label: '图片生成' },
  { key: 'calculation', label: '数据计算' },
  { key: 'table', label: '表格生成' },
  { key: 'prompt', label: '提示词模板' }
];

const templates = [
  { title: '文献证据核查', text: '请围绕一个研究问题检索资料，区分来源主张、原文证据与可推导结论。按问题陈述、研究发现、结论和参考文献组织报告。' },
  { title: '研究方法对比', text: '请比较相关研究采用的研究设计、样本和评价指标。说明各研究结果可比较的范围，并列出原文出处。' },
  { title: '课程实践综述', text: '请综述相关教学实践，说明研究背景、课程设计、评价方法及适用范围。请根据文献和知识库中的证据撰写。' }
];

function parseValues(input: string) {
  const words = input.trim().split(/[\s,，;；]+/u).filter(Boolean);
  const values = words.map(Number);
  if (!values.length || values.length > 200 || values.some((value) => !Number.isFinite(value) || Math.abs(value) > 1e12)) {
    throw new Error('请填写 1 至 200 个有效数字，以逗号或空格分隔。');
  }
  return values;
}

function makeChart(values: number[]) {
  const width = 900;
  const height = 440;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F3F7FD';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#182638';
  ctx.font = 'bold 27px "Microsoft YaHei", sans-serif';
  ctx.fillText('研究数据分布', 44, 53);
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const span = max - min || 1;
  const baseline = 370 - 280 * (-min / span);
  const step = (width - 88) / values.length;
  ctx.strokeStyle = '#65758B';
  ctx.beginPath();
  ctx.moveTo(44, baseline);
  ctx.lineTo(width - 44, baseline);
  ctx.stroke();
  values.forEach((value, index) => {
    const bar = 280 * value / span;
    const x = 44 + step * index + step * .2;
    ctx.fillStyle = '#1C5399';
    ctx.fillRect(x, bar >= 0 ? baseline - bar : baseline, step * .6, Math.abs(bar));
    ctx.fillStyle = '#182638';
    ctx.font = '15px sans-serif';
    ctx.fillText(String(value), x, bar >= 0 ? baseline - bar - 6 : baseline - bar + 18, step * .85);
  });
  return canvas.toDataURL('image/png');
}

export function ResearchAgentTools({ onPrompt }: { onPrompt: (value: string) => void }) {
  const [tool, setTool] = useState('analysis');
  const [input, setInput] = useState('');
  const [numbers, setNumbers] = useState<number[] | null>(null);
  const [table, setTable] = useState<string[][] | null>(null);
  const [chart, setChart] = useState('');
  const [error, setError] = useState('');
  const [calculation, setCalculation] = useState('平均值');
  function reset(key: string) {
    setTool(key);
    setNumbers(null);
    setTable(null);
    setChart('');
    setInput('');
    setError('');
  }
  function execute() {
    setError('');
    setNumbers(null);
    setTable(null);
    setChart('');
    try {
      if (tool === 'table') {
        const rows = input.trim().split(/\r?\n/u).filter(Boolean);
        const separator = rows.some((row) => row.includes('\t')) ? '\t' : /[,，]/u;
        const cells = rows.map((row) => row.split(separator).map((cell) => cell.trim()));
        if (!cells.length || cells.length > 40 || cells[0].length > 12 || cells.some((row) => row.length !== cells[0].length)) {
          throw new Error('请填写对齐的数据表，最多 40 行、12 列。每列以制表符或逗号分隔。');
        }
        setTable(cells);
      } else {
        const values = parseValues(input);
        if (tool === 'image') {
          if (values.length > 24) throw new Error('一张图片最多绘制 24 个数值。');
          setChart(makeChart(values));
        } else {
          setNumbers(values);
        }
      }
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  const total = numbers?.reduce((sum, value) => sum + value, 0) ?? 0;
  const stats = numbers && {
    样本数: numbers.length,
    合计: total,
    平均值: total / numbers.length,
    最小值: Math.min(...numbers),
    最大值: Math.max(...numbers)
  };
  const format = (value: number) => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6 }).format(value);
  return <Card title="工具集">
    <Tabs items={tools} value={tool} onChange={reset} />
    {tool === 'prompt' ? <div className="agent-skill-grid">
      {templates.map(({ title, text }) => <article className="agent-tool-card" key={title}>
        <h3>{title}</h3><p>{text}</p><button className="btn" onClick={() => onPrompt(text)}>使用模板</button>
      </article>)}
    </div> : <div className="stack">
      <Field label={tool === 'table' ? '原始表格数据' : '数列'} hint={tool === 'table' ? '首行作为表头。使用制表符或逗号分列。' : '数字之间使用逗号或空格。'}>
        <textarea className="input agent-textarea" maxLength={15000} rows={5} value={input} onChange={(event) => setInput(event.target.value)} />
      </Field>
      {tool === 'calculation' && <Field label="计算方式"><select className="select" value={calculation} onChange={(event) => setCalculation(event.target.value)}>
        {['平均值', '合计', '最小值', '最大值'].map((label) => <option key={label}>{label}</option>)}
      </select></Field>}
      <div className="btn-row"><button className="btn btn-primary" disabled={!input.trim()} onClick={execute}>
        {tool === 'table' ? '生成表格' : tool === 'image' ? '生成数据图片' : '计算'}
      </button></div>
      {error && <InfoNote tone="danger">{error}</InfoNote>}
      {stats && <dl className="agent-metrics">
        {Object.entries(stats).filter(([label]) => tool === 'analysis' || label === calculation).map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{format(value)}</dd></div>
        ))}
      </dl>}
      {table && <div className="stack">
        <table className="agent-table"><thead><tr>{table[0].map((cell, index) => <th key={index} scope="col">{cell}</th>)}</tr></thead><tbody>
          {table.slice(1).map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}
        </tbody></table>
        <div className="btn-row"><button className="btn" onClick={() => {
          const csv = table.map((row) => row.map((cell) => '"' + (/^[=+@\-\t\r]/u.test(cell) ? "'" : '') + cell.replace(/"/g, '""') + '"').join(',')).join('\r\n');
          downloadBlob(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), '研究数据表.csv');
        }}>下载 CSV</button></div>
      </div>}
      {chart && <figure className="agent-generated-image"><img src={chart} alt="按输入数列生成的柱状图" /><figcaption><a className="btn" href={chart} download="研究数据图片.png">下载 PNG</a></figcaption></figure>}
    </div>}
  </Card>;
}
