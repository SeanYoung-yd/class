export interface BeautifyResultLike {
  applied?: boolean;
  message?: string;
}

export type BeautifyFeedback = { type: 'success' | 'warn'; text: string };

/** 不支持指令必须用 warn 展示后端原文，不能固定成功文案（D-02）。 */
export function beautifyFeedback(result: BeautifyResultLike): BeautifyFeedback {
  if (result.applied) {
    return { type: 'success', text: result.message ?? '美化指令已处理' };
  }
  return { type: 'warn', text: result.message ?? '仅支持配色/节点样式/强调核心三类指令，未修改数据' };
}
