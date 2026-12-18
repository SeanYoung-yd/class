import pptxgen from 'pptxgenjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const pptx = new pptxgen();
pptx.layout = 'LAYOUT_WIDE';
pptx.author = 'EduCourse 智课平台课程团队';
pptx.company = '云南警官学院侦查学院';
pptx.subject = '刑事侦查学课程课件';
pptx.title = '刑事侦查学：现场勘查与证据审查';
pptx.lang = 'zh-CN';
pptx.theme = { headFontFace: 'Microsoft YaHei', bodyFontFace: 'Microsoft YaHei', lang: 'zh-CN' };
const NAVY = '1F4E8C', BLUE = '2E7DD1', GREY = '6B7280', LIGHT = 'F5F7FA';
// 自制现场保护示意图：用像素绘制并编码为 PNG，避免使用外部版权素材或 1×1 占位图。
function crc32(buf) {
  let c;
  const table = crc32.table ?? (crc32.table = Array.from({ length: 256 }, (_, n) => {
    c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  }));
  let crc = 0xFFFFFFFF;
  for (const byte of buf) crc = table[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function makeScenePng() {
  const W = 960, H = 540;
  const px = Buffer.alloc(W * H * 3, 0xF5);
  const set = (x, y, r, g, b) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 3; px[i] = r; px[i + 1] = g; px[i + 2] = b; };
  const rect = (x0, y0, x1, y1, color, width = 1) => {
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) if (x - x0 < width || x1 - x < width || y - y0 < width || y1 - y < width) set(x, y, ...color);
  };
  const fill = (x0, y0, x1, y1, color) => { for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) set(x, y, ...color); };
  const line = (x0, y0, x1, y1, color, width = 3) => {
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy, x = x0, y = y0;
    while (true) {
      for (let oy = -Math.floor(width / 2); oy <= Math.floor(width / 2); oy += 1) for (let ox = -Math.floor(width / 2); ox <= Math.floor(width / 2); ox += 1) set(x + ox, y + oy, ...color);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
  };
  const disc = (cx, cy, radius, color) => { for (let y = -radius; y <= radius; y += 1) for (let x = -radius; x <= radius; x += 1) if (x * x + y * y <= radius * radius) set(cx + x, cy + y, ...color); };
  const digit = { '1': ['010', '110', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'], '3': ['111', '001', '111', '001', '111'] };
  const number = (n, x, y, scale, color) => { const glyph = digit[n]; glyph.forEach((row, ry) => row.split('').forEach((bit, rx) => { if (bit === '1') fill(x + rx * scale, y + ry * scale, x + rx * scale + scale - 1, y + ry * scale + scale - 1, color); })); };
  fill(0, 0, W - 1, H - 1, [0xF5, 0xF7, 0xFA]);
  rect(50, 60, 910, 480, [0x1F, 0x4E, 0x8C], 7);
  fill(62, 72, 898, 468, [0xEA, 0xF1, 0xF9]);
  rect(330, 180, 630, 360, [0xC0, 0x39, 0x2B], 6);
  fill(342, 192, 618, 348, [0xFD, 0xEC, 0xEA]);
  line(120, 430, 360, 275, [0x2E, 0x7D, 0xD1], 4);
  line(360, 275, 470, 270, [0x2E, 0x7D, 0xD1], 4);
  line(610, 220, 790, 150, [0xC8, 0x7A, 0x15], 4);
  disc(90, 440, 26, [0x1E, 0x8E, 0x5A]); number('1', 82, 431, 4, [0xFF, 0xFF, 0xFF]);
  disc(480, 270, 30, [0xC0, 0x39, 0x2B]); number('2', 470, 259, 4, [0xFF, 0xFF, 0xFF]);
  disc(820, 140, 26, [0xC8, 0x7A, 0x15]); number('3', 812, 131, 4, [0xFF, 0xFF, 0xFF]);
  for (let i = 0; i < 6; i += 1) fill(700 + i * 18, 380, 708 + i * 18, 388, [0x6B, 0x72, 0x80]);
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y += 1) { raw[y * (W * 3 + 1)] = 0; px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  return `data:image/png;base64,${png.toString('base64')}`;
}
const PNG = makeScenePng();

function header(slide, title, no) {
  slide.background = { color: 'FFFFFF' };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: NAVY }, line: { color: NAVY } });
  slide.addText(title, { x: 0.6, y: 0.35, w: 11.8, h: 0.7, fontSize: 28, bold: true, color: '1F2937', fontFace: 'Microsoft YaHei' });
  slide.addText('刑事侦查学 · 现场勘查与证据审查', { x: 0.6, y: 6.9, w: 8, h: 0.3, fontSize: 10, color: GREY });
  slide.addText(String(no), { x: 12.3, y: 6.9, w: 0.5, h: 0.3, fontSize: 10, color: GREY, align: 'right' });
}
function bullets(slide, items, y = 1.35) {
  slide.addText(items.map((t) => ({ text: t, options: { bullet: { indent: 16 }, breakLine: true } })), { x: 0.8, y, w: 11.6, h: 4.8, fontSize: 18, color: '1F2937', lineSpacingMultiple: 1.35, valign: 'top' });
}

let slide = pptx.addSlide(); slide.background = { color: NAVY };
slide.addText('刑事侦查学', { x: 0.9, y: 1.8, w: 11.5, h: 1.1, fontSize: 48, bold: true, color: 'FFFFFF' });
slide.addText('现场勘查 · 侦查措施 · 讯问取证 · 证据审查', { x: 0.9, y: 3.0, w: 11.5, h: 0.6, fontSize: 22, color: 'D6E4F2' });
slide.addText('EduCourse 智课平台 · 课程讲义配套课件', { x: 0.9, y: 5.6, w: 10, h: 0.4, fontSize: 13, color: '9DB6D2' });

const pages = [
  ['课程目标与学习方法', ['以证据为核心，贯通现场勘查、侦查措施、讯问与证据审查。', '通过案例研判、模拟演练与过程性评价训练程序意识与证据意识。', '完成 27 个任务点、3 个门禁组与 2 档高阶分层学习。']],
  ['现场保护的范围与先期处置', ['先期到达现场后立即划定保护范围、设置警戒。', '记录现场原始状态、天气、在场人员与进出情况。', '对可能灭失的痕迹物证先固定后提取，防止二次破坏。']],
  ['现场访问的对象与笔录要素', ['优先访问发现人、报案人、被害人及周边知情群众。', '访问应当个别进行，重点了解发现经过与现场变动。', '笔录载明时间、地点、访问人、问答内容与签名。']],
  ['现场勘验的步骤与见证制度', ['按照先静后动、先外后内、先地面后空间的顺序勘验。', '运用照相、录像、绘图、提取等方法固定痕迹物证。', '勘验检查应当有见证人见证并在笔录上签名。']],
  ['痕迹物证的发现、固定与提取', ['发现痕迹先拍照固定，标明位置、方向与相互关系。', '按类别选择提取方法，制作提取笔录并登记保管。', '保证证据保管链完整、可追溯。']],
  ['生物物证与保管链', ['更换手套、使用无菌工具，避免交叉污染。', '单独封装、低温保存，避免阳光直射与反复冻融。', '提取、封装、送检、接收、退还逐环节登记。']],
  ['电子数据的提取与完整性校验', ['优先扣押原始存储介质，无法扣押时制作镜像。', '记录设备信息、提取方法、时间、人员与校验算法。', '使用 SHA-256 校验镜像完整性并封存归档。']],
  ['侦查实验的条件与安全控制', ['在与原事件相似的时间、地点、环境条件下进行。', '制定实验方案与安全预案，明确终止条件。', '禁止有伤风化、侮辱人格或者有危险的行为。']],
  ['讯问准备与权利保障', ['熟悉案情与证据，制定讯问提纲，明确讯问重点。', '告知权利义务，保障律师帮助权与饮食休息。', '未成年人讯问通知法定代理人或者合适成年人到场。']],
  ['证据审查的合法性与真实性', ['审查取证主体、程序、方法与证据形式是否合法。', '审查证据形成、保管与鉴定过程是否可靠。', '对非法证据依法排除，对瑕疵证据补正或合理解释。']],
  ['证据链构建与案件串并', ['证据之间相互印证、环环相扣，排除合理怀疑。', '通过客观证据、鉴定意见、补充侦查补强薄弱环节。', '串并综合痕迹、手段、时空与电子数据多维信息。']]
];
pages.slice(0, 8).forEach(([title, items], i) => { const s = pptx.addSlide(); header(s, title, i + 2); bullets(s, items); });

// 图表页（第 13 页）
let chartSlide = pptx.addSlide(); header(chartSlide, '痕迹物证分类与证据审查维度', 10);
chartSlide.addChart(pptx.ChartType.bar, [{ name: '教学示例', labels: ['手印', '足迹', '工具痕迹', '生物物证', '电子数据'], values: [18, 22, 12, 9, 14] }], { x: 0.7, y: 1.3, w: 6.2, h: 4.6, showTitle: true, title: '痕迹物证分类（件）', showValue: true, chartColors: [NAVY], catAxisLabelColor: GREY, valAxisLabelColor: GREY });
chartSlide.addChart(pptx.ChartType.line, [{ name: '审查通过率', labels: ['现场勘查', '侦查措施', '讯问取证', '证据审查'], values: [86, 82, 78, 84] }], { x: 7.1, y: 1.3, w: 5.5, h: 4.6, showTitle: true, title: '四维能力达成（分）', showValue: true, chartColors: [BLUE], catAxisLabelColor: GREY, valAxisLabelColor: GREY });
chartSlide.addText('数据为课程教学示例，用于说明图表阅读方式。', { x: 0.8, y: 6.25, w: 11.6, h: 0.3, fontSize: 10, color: GREY });

// 表格页（第 14 页）
let tableSlide = pptx.addSlide(); header(tableSlide, '现场访问笔录要素', 11);
tableSlide.addTable([
  [{ text: '要素', options: { bold: true } }, { text: '记录内容', options: { bold: true } }],
  ['基本信息', '访问时间、地点、访问人、被访问人身份与联系方式'],
  ['发现经过', '何时、何地、如何发现案件或异常情况'],
  ['现场变动', '人员进出、物品移动、抢救与保护措施'],
  ['可疑情况', '可疑人员、车辆、声音、物品及其特征'],
  ['签名确认', '被访问人核对后签名，见证人签名']
], { x: 0.8, y: 1.35, w: 11.7, colW: [2.4, 9.3], border: { type: 'solid', color: 'E5E8EE', pt: 1 }, fill: { color: 'FFFFFF' }, fontSize: 15, color: '1F2937', rowH: 0.65 });

// 图片页（第 12 页）
const s = pptx.addSlide(); header(s, '现场保护示意', 12);
s.addShape(pptx.ShapeType.rect, { x: 0.9, y: 1.4, w: 7.3, h: 4.4, fill: { color: LIGHT }, line: { color: 'E5E8EE' } });
s.addImage({ data: PNG, x: 1.2, y: 1.7, w: 6.7, h: 3.8, altText: '现场保护示意图：警戒范围、中心现场与物证位置' });
s.addText('图 1 · 警戒范围与中心现场', { x: 8.6, y: 1.6, w: 4.1, h: 1.2, fontSize: 16, color: '1F2937' });
s.addText('示意图用于教学说明；实际现场以勘验笔录与照片为准。', { x: 8.6, y: 2.9, w: 4.0, h: 1.6, fontSize: 13, color: GREY });

const out = path.resolve('public/samples/criminal-investigation-12-slides.pptx');
await pptx.writeFile({ fileName: out });
console.log(out, fs.statSync(out).size);
