import type { FrontierPaper, FrontierTopic } from '@/domain/academicFrontier';

export interface FrontierJournal {
  id: string;
  name: string;
  publisher: string;
  issn: string;
  impact: number;
  year: number;
  index: string;
  citations: number;
  citationUrl: string;
  metricsUrl: string;
  issuesUrl: string;
  topics: readonly FrontierTopic[];
}

export const frontierJournals: FrontierJournal[] = [
  { id: 'scientific-data', name: 'Scientific Data', publisher: 'Springer Nature', issn: '2052-4463', impact: 7.2, year: 2025,
    index: 'SCIE · Scopus · DOAJ', citations: 416076, citationUrl: 'https://openalex.org/S2607323502',
    metricsUrl: 'https://www.nature.com/sdata/journal-impact', issuesUrl: 'https://www.nature.com/sdata/volumes',
    topics: ['开放科学', '研究方法'] },
  { id: 'nature-mi', name: 'Nature Machine Intelligence', publisher: 'Springer Nature', issn: '2522-5839', impact: 29.8, year: 2025,
    index: 'SCIE · Scopus', citations: 197680, citationUrl: 'https://openalex.org/S2912241403',
    metricsUrl: 'https://www.nature.com/natmachintell/journal-impact', issuesUrl: 'https://www.nature.com/natmachintell/volumes',
    topics: ['人工智能', '研究方法'] }
];

export interface FrontierScholar {
  id: string;
  name: string;
  organization: string;
  field: string;
  directions: string[];
  index: string;
  initials: string;
  photo?: string;
  works?: number;
  worksSource: string;
  url: string;
  topics: readonly FrontierTopic[];
  paperIds: string[];
}

export const frontierScholars: FrontierScholar[] = [
  { id: 'fei-fei-li', name: 'Fei-Fei Li', organization: 'Stanford University', field: '计算机科学',
    directions: ['计算机视觉', '视觉数据集', '以人为本的人工智能'], index: 'OpenAlex · DBLP',
    initials: 'FL', photo: 'https://profiles.stanford.edu/proxy/api/cap/profiles/15052/resources/profilephoto/350x350.1550534393295.jpg', works: 584, worksSource: 'https://openalex.org/A5100450462', url: 'https://profiles.stanford.edu/fei-fei-li',
    topics: ['人工智能', '研究方法'], paperIds: ['imagenet'] },
  { id: 'christopher-manning', name: 'Christopher D. Manning', organization: 'Stanford University', field: '计算语言学',
    directions: ['自然语言处理', '信息检索', '语言表示'], index: 'OpenAlex · DBLP',
    initials: 'CM', works: 752, worksSource: 'https://openalex.org/A5046006076', url: 'https://nlp.stanford.edu/~manning/',
    topics: ['人工智能', '信息检索'], paperIds: ['glove'] }
];

export interface FrontierConference {
  id: string;
  name: string;
  location: string;
  date: string;
  end: string;
  url: string;
  topics: readonly FrontierTopic[];
  paperId: string;
}

export const frontierConferences: FrontierConference[] = [
  { id: 'emnlp-2020', name: 'EMNLP 2020', location: '线上', date: '2020-11-16', end: '2020-11-20',
    url: 'https://aclanthology.org/events/emnlp-2020/', topics: ['信息检索', '人工智能'], paperId: 'dpr' },
  { id: 'naacl-2019', name: 'NAACL 2019', location: '美国 · 明尼阿波利斯', date: '2019-06-02', end: '2019-06-07',
    url: 'https://aclanthology.org/events/naacl-2019/', topics: ['人工智能', '研究方法'], paperId: 'bert' },
  { id: 'cvpr-2009', name: 'CVPR 2009', location: '美国 · 迈阿密', date: '2009-06-20', end: '2009-06-25',
    url: 'https://dblp.org/db/conf/cvpr/cvpr2009.html', topics: ['人工智能', '研究方法'], paperId: 'imagenet' }
];

export const frontierCatalog: FrontierPaper[] = [
  { id: 'fair', title: 'The FAIR Guiding Principles for scientific data management and stewardship',
    authors: 'Mark D. Wilkinson, Michel Dumontier, et al.', language: 'en', source: 'Scientific Data',
    published: '2016-03-15', doi: '10.1038/sdata.2016.18', journalId: 'scientific-data', topics: ['开放科学', '研究方法'],
    abstract: 'This article presents the FAIR Guiding Principles for scientific data management and stewardship: data and metadata should be Findable, Accessible, Interoperable, and Reusable. The principles also emphasize that computers should be able to discover and use the resources.',
    chineseSummary: '本文提出科学数据管理与治理的 FAIR 指导原则。数据与元数据应可查找、可访问、可互操作和可复用，同时应便于计算机发现和利用。',
    highlights: { viewpoint: '让研究数据和元数据可查找、可访问、可互操作、可复用。', method: '提出适用于数据管理与治理的一组指导原则，并强调机器可读性。', conclusion: '数据发布应同时考虑机器发现、访问协议、语义共享和许可。' } },
  { id: 'law-ai', title: 'A challenge for the law and artificial intelligence', authors: 'Thomas Burri', language: 'en',
    source: 'Nature Machine Intelligence', published: '2023-12-18', doi: '10.1038/s42256-023-00768-5',
    journalId: 'nature-mi', topics: ['人工智能', '研究方法'] },
  { id: 'dpr', title: 'Dense Passage Retrieval for Open-Domain Question Answering',
    authors: 'Vladimir Karpukhin, Barlas Oğuz, et al.', language: 'en', source: 'EMNLP 2020', published: '2020-11-16',
    doi: '10.18653/v1/2020.emnlp-main.550', url: 'https://aclanthology.org/2020.emnlp-main.550/', conferenceId: 'emnlp-2020',
    topics: ['信息检索', '人工智能'], abstract: 'The paper uses a dual-encoder framework to learn dense representations of questions and passages for open-domain question answering, and evaluates retrieval on benchmark datasets.',
    chineseSummary: '论文使用双编码器框架学习开放域问答中的问题和段落的密集表示，并在基准数据集上评估检索效果。',
    highlights: { viewpoint: '开放域问答可以通过学习向量表示进行段落检索。', method: '使用双编码器分别编码问题与段落，并在开放域问答基准上实验。', conclusion: '论文报告密集检索在文中多数基准上的检索指标优于比较的稀疏检索方法。' } },
  { id: 'bert', title: 'BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding',
    authors: 'Jacob Devlin, Ming-Wei Chang, Kenton Lee, Kristina Toutanova', language: 'en', source: 'NAACL 2019',
    published: '2019-06-02', doi: '10.18653/v1/N19-1423', url: 'https://aclanthology.org/N19-1423/',
    conferenceId: 'naacl-2019', topics: ['人工智能', '研究方法'],
    abstract: 'BERT pre-trains deep bidirectional representations by jointly conditioning on left and right context. The pretrained model is fine-tuned with task-specific output layers.',
    chineseSummary: 'BERT 将左右上下文共同用于预训练深度双向表示，再通过面向特定任务的输出层微调预训练模型。',
    highlights: { viewpoint: '双向上下文预训练可用于构建通用语言表示。', method: '预训练 Transformer 编码器，再针对问答、推理等任务微调。', conclusion: '论文报告多项自然语言理解基准结果有所改善。' } },
  { id: 'imagenet', title: 'ImageNet: A Large-Scale Hierarchical Image Database',
    authors: 'Jia Deng, Wei Dong, Richard Socher, Li-Jia Li, Kai Li, Fei-Fei Li', language: 'en', source: 'CVPR 2009',
    published: '2009-06-20', doi: '10.1109/CVPR.2009.5206848', conferenceId: 'cvpr-2009', topics: ['人工智能', '研究方法'],
    abstract: 'ImageNet organizes images into a hierarchy based on WordNet synsets. The paper describes the collection and verification pipeline and reports the early scope of the resource.' },
  { id: 'glove', title: 'GloVe: Global Vectors for Word Representation', authors: 'Jeffrey Pennington, Richard Socher, Christopher D. Manning',
    language: 'en', source: 'EMNLP 2014', published: '2014-10-25', doi: '10.3115/v1/D14-1162',
    url: 'https://aclanthology.org/D14-1162/', topics: ['信息检索', '人工智能'],
    abstract: 'GloVe trains word vectors using global word co-occurrence statistics and evaluates the representations on word analogy, similarity, and named entity recognition tasks.' },
  { id: 'rag', title: 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks',
    authors: 'Patrick Lewis, Ethan Perez, et al.', language: 'en', source: 'arXiv', published: '2020-05-22',
    doi: '10.48550/arXiv.2005.11401', url: 'https://arxiv.org/abs/2005.11401', preprint: 'arxiv',
    topics: ['信息检索', '人工智能'], abstract: 'Retrieval-augmented generation combines a pretrained sequence-to-sequence model with a non-parametric document index for knowledge-intensive language tasks.',
    chineseSummary: '检索增强生成结合预训练序列到序列模型与非参数文档索引，用于处理知识密集型语言任务。',
    highlights: { viewpoint: '生成模型可以在回答时结合外部文档检索。', method: '结合预训练的序列到序列模型和文档索引，比较两种检索增强生成方案。', conclusion: '论文在多项知识密集型任务上报告了检索增强的效果。' } },
  { id: 'rs-open-data', title: 'From Open Data to Open Science?: A Semantic Diagnosis of Public Science and Technology Data',
    authors: 'Jeong et al.', language: 'en', source: 'ResearchSquare', published: '2026-01-29',
    doi: '10.21203/rs.3.rs-8440351/v1', preprint: 'researchsquare', topics: ['开放科学', '研究方法'] },
  { id: 'preprints-open-data', title: 'Mitigating Challenges of Open Government Data',
    authors: 'Dvir et al.', language: 'en', source: 'preprints', published: '2017-12-26',
    doi: '10.20944/preprints201712.0182.v1', preprint: 'preprints', topics: ['开放科学', '研究方法'] },
  { id: '10.1101/099796', title: 'QuPath: Open source software for digital pathology image analysis',
    authors: 'Peter Bankhead, Maurice B Loughrey, José A Fernández, et al.', language: 'en', source: 'bioRxiv',
    published: '2017-01-12', doi: '10.1101/099796', preprint: 'biorxiv', topics: ['开放科学', '研究方法'],
    abstract: 'QuPath is an open-source, extensible platform for digital pathology and whole-slide image analysis. The authors describe batch processing, scripting and support for sharing new image analysis algorithms.',
    chineseSummary: '论文介绍了面向数字病理和全切片图像分析的开源软件 QuPath，支持批处理、脚本和分析算法共享。',
    highlights: { viewpoint: '数字病理需要可扩展的开源图像分析平台。', method: '在 QuPath 中整合批处理、脚本和图像分析工具。', conclusion: '平台也可用于其他生物医学图像分析任务。' } },
  { id: '10.64898/2026.08.05.26359702', title: 'Neural Alterations in Chronic Pain: MRI Analysis',
    authors: 'Lital Cohen-Blum, Shaked Eizman, Pascal Tétreault, Or Duek', language: 'en', source: 'medRxiv',
    published: '2026-08-07', doi: '10.64898/2026.08.05.26359702', preprint: 'medrxiv', topics: ['研究方法', '开放科学'],
    abstract: 'This secondary analysis compares anatomical and resting-state MRI data from 56 people with chronic knee pain and 20 pain-free controls. The authors report group differences in functional connectivity and gray matter volume.',
    chineseSummary: '论文对公开 MRI 数据进行二次分析，比较 56 名慢性膝痛患者与 20 名无疼痛对照者的功能连接和灰质体积。',
    highlights: { viewpoint: '公开影像数据可用于研究慢性膝痛相关的脑结构和功能变化。', method: '用网络统计和贝叶斯多变量回归比较两组 MRI 数据。', conclusion: '预印本报告两组在功能连接和灰质体积上存在差异。' } }
];

export const publicSourceQueries: Record<FrontierTopic, string> = {
  开放科学: 'open data open science',
  人工智能: 'artificial intelligence',
  信息检索: 'information retrieval',
  研究方法: 'research methodology',
  课程教学: 'education'
};
