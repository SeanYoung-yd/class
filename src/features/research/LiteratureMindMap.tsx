import { literatureEvidenceLabel, type LiteratureConceptMap, type LiteratureEvidence } from './literatureConcepts';

export function LiteratureMindMap({ map, onChapter, onEvidence }: {
  map: LiteratureConceptMap;
  onChapter: (page: number) => void;
  onEvidence: (evidence: LiteratureEvidence, word?: string) => void;
}) {
  return <div className="reader-tree" aria-label="文献概念脑图">
    <b>{map.title}</b>
    <ul>
      {map.chapters.map(({ page, title, concepts, relations }, index) => (
        <li key={page}>
          <details open={index === 0}>
            <summary>{title}</summary>
            <div className="reader-tree-branch">
              <button className="link-btn" onClick={() => onChapter(page)}>第 {page} 页原文</button>
              {concepts.length ? <div className="reader-tree-concepts" aria-label="章节概念">
                {concepts.map(({ label, evidence }) => (
                  <button key={label} className="btn btn-sm" onClick={() => onEvidence(evidence, label)} title={literatureEvidenceLabel(evidence)}>{label}</button>
                ))}
              </div> : <p className="caption">本章暂无可提取的概念。</p>}
              {relations.length > 0 && <div className="reader-tree-relations" aria-label="概念关系">
                {relations.map(({ from, to, kind, evidence }, relationIndex) => (
                  <button key={relationIndex} className="reader-tree-relation" onClick={() => onEvidence(evidence)} title={literatureEvidenceLabel(evidence)}>
                    <span>{from}</span><small>{kind}</small><span>{to}</span>
                  </button>
                ))}
              </div>}
            </div>
          </details>
        </li>
      ))}
    </ul>
  </div>;
}
